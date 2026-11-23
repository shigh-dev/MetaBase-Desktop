// src\main\modules\accounting\accounting.journals.service.ts
import { createHash } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isJournalListRequest, isJournalGetRequest,
  isJournalCreateDraftRequest } from '../../../shared/contracts/accounting/journal-drafts'
import type { JournalListRequest, JournalGetRequest, JournalCreateDraftRequest,
  JournalDraftRecord, JournalListResult } from '../../../shared/contracts/accounting/journal-drafts'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS, requireAccountingDevice,
  accountingFailure } from './accounting.access'
import { appendAccountingAudit } from './accounting.audit'
import { validateJournalAmounts } from './accounting.journals.validation'
const lineSelect = { id: true, lineKey: true, lineNumber: true, ledgerAccountId: true,
  accountCodeSnapshot: true, currencyCode: true, debitMinor: true, creditMinor: true
} as const satisfies Prisma.JournalLineSelect
const journalSelect = { id: true, entryCode: true, accountingPeriodId: true, branchId: true,
  baseCurrencyCode: true, type: true, status: true, sourceType: true,
  description: true, accountingDate: true, baseDebitMinor: true, baseCreditMinor: true,
  lineCount: true, version: true, createdAt: true,
  lines: { select: lineSelect, orderBy: { lineNumber: 'asc' } }
} as const satisfies Prisma.JournalEntrySelect
type JournalRow = Prisma.JournalEntryGetPayload<{ select: typeof journalSelect }>
function record(row: JournalRow): JournalDraftRecord {
  if (row.type !== 'GENERAL' || row.status !== 'DRAFT' || row.sourceType !== 'MANUAL')
    throw new RpcFault('CONFLICT')
  return { ...row, type: 'GENERAL', status: 'DRAFT', sourceType: 'MANUAL',
    accountingDate: row.accountingDate.toISOString(),
    baseDebitMinor: row.baseDebitMinor.toString(), baseCreditMinor: row.baseCreditMinor.toString(),
    createdAt: row.createdAt.toISOString(),
    lines: row.lines.map(line => ({ ...line,
      debitMinor: line.debitMinor.toString(), creditMinor: line.creditMinor.toString() })) }
}
function fingerprint(input: JournalCreateDraftRequest): string {
  return createHash('sha256').update(JSON.stringify({ legalEntityId: input.legalEntityId,
    branchId: input.branchId, accountingPeriodId: input.accountingPeriodId,
    entryCode: input.entryCode, description: input.description,
    accountingDate: input.accountingDate, lines: input.lines.map(line => ({
      lineKey: line.lineKey, ledgerAccountId: line.ledgerAccountId,
      debitMinor: line.debitMinor, creditMinor: line.creditMinor
    })) })).digest('hex')
}
export const accountingJournalsService = {
  async list(ctx: RpcContext, input: JournalListRequest): Promise<JournalListResult> {
    if (!isJournalListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.JOURNALS_VIEW, input.legalEntityId)
    const db = await connectDatabase()
    const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, sourceType: 'MANUAL' as const,
      type: 'GENERAL' as const, status: 'DRAFT' as const }
    const [total, rows] = await Promise.all([
      db.journalEntry.count({ where }),
      db.journalEntry.findMany({ where, select: journalSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize })
    ])
    return { items: rows.map(record), total, page: input.page, pageSize: input.pageSize }
  },
  async get(ctx: RpcContext, input: JournalGetRequest): Promise<JournalDraftRecord | null> {
    if (!isJournalGetRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.JOURNALS_VIEW, input.legalEntityId)
    const db = await connectDatabase()
    const row = await db.journalEntry.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId: input.legalEntityId, branchId: input.branchId,
      id: input.journalEntryId, sourceType: 'MANUAL', type: 'GENERAL', status: 'DRAFT'
    }, select: journalSelect })
    return row ? record(row) : null
  },
  async createDraft(ctx: RpcContext, input: JournalCreateDraftRequest): Promise<JournalDraftRecord> {
    if (!isJournalCreateDraftRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.JOURNALS_MANAGE, input.legalEntityId)
    const total = validateJournalAmounts(input)
    const calculationHash = fingerprint(input)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async tx => {
        await requireAccountingDevice(tx, actor, input.legalEntityId, input.branchId)
        const existing = await tx.journalEntry.findFirst({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          idempotencyKey: input.idempotencyKey
        }, select: { ...journalSelect, calculationHash: true,
          createdById: true, originDeviceId: true } })
        if (existing) {
          if (existing.branchId !== input.branchId || existing.calculationHash !== calculationHash ||
            existing.createdById !== actor.userId || existing.originDeviceId !== actor.deviceId)
            throw new RpcFault('CONFLICT')
          return record(existing)
        }
        const period = await tx.accountingPeriod.findFirst({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          id: input.accountingPeriodId, status: { in: ['PLANNED','OPEN'] }
        }, select: { baseCurrencyCode: true, startsAt: true, endsAt: true,
          fiscalYearId: true } })
        const accountingDate = new Date(input.accountingDate)
        if (!period || accountingDate < period.startsAt || accountingDate >= period.endsAt)
          throw new RpcFault('INVALID_REQUEST')
        const settings = await tx.legalEntitySettings.findFirst({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId
        }, select: { functionalCurrencyCode: true } })
        if (!settings || settings.functionalCurrencyCode !== period.baseCurrencyCode)
          throw new RpcFault('CONFLICT')
        const fiscal = await tx.fiscalYear.findFirst({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          id: period.fiscalYearId, status: { in: ['DRAFT','OPEN'] }
        }, select: { id: true } })
        if (!fiscal) throw new RpcFault('INVALID_REQUEST')
        const ids = [...new Set(input.lines.map(line => line.ledgerAccountId))]
        const accounts = await tx.ledgerAccount.findMany({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          id: { in: ids }, status: { in: ['DRAFT','ACTIVE'] },
          isPostable: true, isControlAccount: false, isSystemProtected: false,
          allowManualPosting: true
        }, select: { id: true, code: true, name: true, type: true,
          normalBalance: true, currencyPolicy: true, currencyCode: true } })
        if (accounts.length !== ids.length) throw new RpcFault('INVALID_REQUEST')
        const byId = new Map(accounts.map(account => [account.id, account]))
        for (const account of accounts) {
          if (account.currencyPolicy === 'SPECIFIC_CURRENCY' &&
            account.currencyCode !== period.baseCurrencyCode) throw new RpcFault('INVALID_REQUEST')
        }
        const row = await tx.journalEntry.create({ data: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, accountingPeriodId: input.accountingPeriodId,
          baseCurrencyCode: period.baseCurrencyCode, entryCode: input.entryCode,
          type: 'GENERAL', status: 'DRAFT', sourceType: 'MANUAL',
          postingPurpose: 'PRIMARY', postingRevision: 1,
          description: input.description.trim(), accountingDate,
          baseDebitMinor: total.debit, baseCreditMinor: total.credit,
          lineCount: input.lines.length, postedLineCount: 0,
          requiresApproval: true, requiresReconciliation: false,
          isSystemGenerated: false, isOfflineOrigin: false,
          calculationVersion: 1, calculationHash,
          idempotencyKey: input.idempotencyKey,
          createdById: actor.userId, updatedById: actor.userId, originDeviceId: actor.deviceId
        }, select: { id: true, version: true } })
        await tx.journalLine.createMany({ data: input.lines.map((line, i) => {
          const account = byId.get(line.ledgerAccountId)
          if (!account) throw new RpcFault('CONFLICT')
          return { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
            journalEntryId: row.id, ledgerAccountId: account.id,
            currencyCode: period.baseCurrencyCode, lineKey: line.lineKey, lineNumber: i + 1,
            source: 'MANUAL' as const, debitMinor: BigInt(line.debitMinor),
            creditMinor: BigInt(line.creditMinor), baseDebitMinor: BigInt(line.debitMinor),
            baseCreditMinor: BigInt(line.creditMinor), accountCodeSnapshot: account.code,
            accountNameSnapshot: account.name, accountTypeSnapshot: account.type,
            normalBalanceSnapshot: account.normalBalance,
            createdById: actor.userId, originDeviceId: actor.deviceId
          }
        }) })
        await appendAccountingAudit(tx, actor, { legalEntityId: input.legalEntityId,
          branchId: input.branchId, actionCode: 'JOURNAL_DRAFT_CREATE',
          resourceType: 'JOURNAL_ENTRY', resourceId: row.id, afterVersion: row.version,
          fields: ['accountingPeriodId','entryCode','accountingDate','lines','status'] })
        const result = await tx.journalEntry.findFirst({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId, id: row.id
        }, select: journalSelect })
        if (!result) throw new RpcFault('CONFLICT')
        return record(result)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return accountingFailure(error) }
  }
}
