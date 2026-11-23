// src\main\modules\accounting\accounting.rules.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isPostingRuleListRequest, isPostingRuleGetRequest,
  isPostingRuleCreateDraftRequest, RULE_SOURCE_TYPES } from
  '../../../shared/contracts/accounting/posting-rules'
import type { PostingRuleListRequest, PostingRuleGetRequest, PostingRuleCreateDraftRequest,
  PostingRuleDraftRecord, PostingRuleListResult, RuleSourceType } from
  '../../../shared/contracts/accounting/posting-rules'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS, requireAccountingDevice,
  accountingFailure } from './accounting.access'
import { postingRuleDraftReplayMatches } from './accounting.rules.validation'
import { appendPostingRuleDraftAudit } from './accounting.rules.audit'

const ruleSelect = { id: true, legalEntityId: true, branchId: true,
  ruleSetKey: true, ruleCode: true, ruleVersion: true, lineNumber: true,
  name: true, sourceType: true, side: true, amountSource: true,
  ledgerAccountId: true, status: true, version: true, effectiveFrom: true,
  effectiveUntil: true, createdAt: true, createdById: true, originDeviceId: true
} as const satisfies Prisma.PostingRuleSelect

type RuleRow = Prisma.PostingRuleGetPayload<{ select: typeof ruleSelect }>
function record(row: RuleRow): PostingRuleDraftRecord {
  if (row.status !== 'DRAFT' || !row.ledgerAccountId ||
      !RULE_SOURCE_TYPES.some(x => x === row.sourceType) ||
      (row.sourceType === 'PAYMENT' ? row.amountSource !== 'PAYMENT_AMOUNT' :
        row.sourceType === 'REFUND' ? row.amountSource !== 'REFUND_AMOUNT' :
          row.amountSource !== 'TOTAL_AMOUNT')) throw new RpcFault('CONFLICT')
  return { id: row.id, legalEntityId: row.legalEntityId, branchId: row.branchId,
    ruleSetKey: row.ruleSetKey, ruleCode: row.ruleCode, ruleVersion: row.ruleVersion,
    lineNumber: row.lineNumber, name: row.name, sourceType: row.sourceType as RuleSourceType,
    side: row.side, amountSource: row.amountSource as PostingRuleDraftRecord['amountSource'],
    ledgerAccountId: row.ledgerAccountId, status: 'DRAFT', version: row.version,
    effectiveFrom: row.effectiveFrom.toISOString(),
    effectiveUntil: row.effectiveUntil?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString() }
}

export const accountingRulesService = {
  async listDrafts(ctx: RpcContext, input: PostingRuleListRequest): Promise<PostingRuleListResult> {
    if (!isPostingRuleListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.POSTING_MANAGE, input.legalEntityId)
    const db = await connectDatabase()
    const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      status: 'DRAFT' as const }
    const [total, rows] = await Promise.all([
      db.postingRule.count({ where }),
      db.postingRule.findMany({ where, select: ruleSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: input.pageSize, skip: (input.page - 1) * input.pageSize })
    ])
    return { items: rows.map(record), total, page: input.page, pageSize: input.pageSize }
  },
  async getDraft(ctx: RpcContext, input: PostingRuleGetRequest): Promise<PostingRuleDraftRecord | null> {
    if (!isPostingRuleGetRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.POSTING_MANAGE, input.legalEntityId)
    const db = await connectDatabase()
    const row = await db.postingRule.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId: input.legalEntityId, id: input.ruleId, status: 'DRAFT' },
      select: ruleSelect })
    return row ? record(row) : null
  },
  async createDraft(ctx: RpcContext,
    input: PostingRuleCreateDraftRequest): Promise<PostingRuleDraftRecord> {
    if (!isPostingRuleCreateDraftRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.POSTING_MANAGE,
      input.legalEntityId)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async tx => {
        await requireAccountingDevice(tx, actor, input.legalEntityId, input.branchId)
        const existing = await tx.postingRule.findFirst({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          ruleSetKey: input.ruleSetKey, ruleVersion: input.ruleVersion,
          lineNumber: input.lineNumber
        }, select: ruleSelect })
        if (existing) {
          if (!postingRuleDraftReplayMatches(existing, input, actor.userId, actor.deviceId))
            throw new RpcFault('CONFLICT')
          return record(existing)
        }
        const [account, settings] = await Promise.all([
          tx.ledgerAccount.findFirst({ where: { tenantId: actor.tenantId,
            legalEntityId: input.legalEntityId, id: input.ledgerAccountId
          }, select: { status: true, isPostable: true, isControlAccount: true,
            isSystemProtected: true,
            currencyPolicy: true, currencyCode: true } }),
          tx.legalEntitySettings.findFirst({ where: { tenantId: actor.tenantId,
            legalEntityId: input.legalEntityId }, select: { functionalCurrencyCode: true } })
        ])
        if (!account || !settings || !settings.functionalCurrencyCode ||
            account.status !== 'ACTIVE' || !account.isPostable || account.isControlAccount ||
            account.isSystemProtected ||
            (account.currencyPolicy === 'SPECIFIC_CURRENCY' &&
              account.currencyCode !== settings.functionalCurrencyCode))
          throw new RpcFault('CONFLICT')
        const row = await tx.postingRule.create({ data: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId ?? null, ledgerAccountId: input.ledgerAccountId,
          ruleSetKey: input.ruleSetKey, ruleCode: input.ruleCode,
          ruleVersion: input.ruleVersion, lineNumber: input.lineNumber,
          name: input.name.trim(), status: 'DRAFT', sourceType: input.sourceType,
          postingPurpose: 'PRIMARY', side: input.side, amountSource: input.amountSource,
          accountSource: 'FIXED', currencyBasis: 'BASE_CURRENCY',
          appliesToReturns: input.sourceType === 'SALES_RETURN' ||
            input.sourceType === 'PURCHASE_RETURN', appliesToReversals: false,
          requiresPartyAccount: false, allowZeroAmount: false,
          requireNonNegativeAmount: true, effectiveFrom: new Date(input.effectiveFrom),
          effectiveUntil: input.effectiveUntil ? new Date(input.effectiveUntil) : null,
          createdById: actor.userId, updatedById: actor.userId,
          originDeviceId: actor.deviceId
        }, select: ruleSelect })
        await appendPostingRuleDraftAudit(tx, actor, { legalEntityId: input.legalEntityId,
          branchId: input.branchId ?? null, resourceId: row.id,
          ruleSetKey: row.ruleSetKey, ruleCode: row.ruleCode })
        return record(row)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return accountingFailure(error) }
  }
}
