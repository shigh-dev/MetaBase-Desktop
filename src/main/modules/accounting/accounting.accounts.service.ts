// src\main\modules\accounting\accounting.accounts.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isLedgerAccountListRequest, isLedgerAccountGetRequest,
  isLedgerAccountCreateRequest } from '../../../shared/contracts/accounting/ledger-accounts'
import type { LedgerAccountListRequest, LedgerAccountGetRequest,
  LedgerAccountCreateRequest, LedgerAccountRecord, LedgerAccountListResult
} from '../../../shared/contracts/accounting/ledger-accounts'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS, requireAccountingDevice,
  accountingFailure } from './accounting.access'
import { appendAccountingAudit } from './accounting.audit'
const accountSelect = { id: true, code: true, name: true, type: true, normalBalance: true,
  currencyPolicy: true, currencyCode: true, parentLedgerAccountId: true,
  hierarchyDepth: true, status: true, isPostable: true, version: true,
  createdAt: true, updatedAt: true } as const satisfies Prisma.LedgerAccountSelect
type AccountRow = Prisma.LedgerAccountGetPayload<{ select: typeof accountSelect }>
function record(row: AccountRow): LedgerAccountRecord {
  return { ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() }
}
export const accountingAccountsService = {
  async list(ctx: RpcContext, input: LedgerAccountListRequest): Promise<LedgerAccountListResult> {
    if (!isLedgerAccountListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.ACCOUNTS_VIEW, input.legalEntityId)
    const db = await connectDatabase()
    const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      ...(input.status ? { status: input.status } : {}) }
    const [total, rows] = await Promise.all([
      db.ledgerAccount.count({ where }),
      db.ledgerAccount.findMany({ where, select: accountSelect,
        orderBy: [{ code: 'asc' }, { id: 'asc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize })
    ])
    return { total, items: rows.map(record), page: input.page, pageSize: input.pageSize }
  },
  async get(ctx: RpcContext, input: LedgerAccountGetRequest): Promise<LedgerAccountRecord | null> {
    if (!isLedgerAccountGetRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.ACCOUNTS_VIEW, input.legalEntityId)
    const db = await connectDatabase()
    const row = await db.ledgerAccount.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId: input.legalEntityId, id: input.accountId }, select: accountSelect })
    return row ? record(row) : null
  },
  async createDraft(ctx: RpcContext, input: LedgerAccountCreateRequest): Promise<LedgerAccountRecord> {
    if (!isLedgerAccountCreateRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.ACCOUNTS_MANAGE, input.legalEntityId)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async tx => {
        await requireAccountingDevice(tx, actor, input.legalEntityId)
        let hierarchyDepth = 0
        if (input.parentLedgerAccountId) {
          const parent = await tx.ledgerAccount.findFirst({ where: {
            tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
            id: input.parentLedgerAccountId, status: { in: ['DRAFT', 'ACTIVE'] }
          }, select: { hierarchyDepth: true, isPostable: true } })
          if (!parent || parent.isPostable || parent.hierarchyDepth >= 11)
            throw new RpcFault('INVALID_REQUEST')
          hierarchyDepth = parent.hierarchyDepth + 1
        }
        if (input.currencyPolicy === 'SPECIFIC_CURRENCY') {
          const currency = await tx.currency.findFirst({ where: {
            code: input.currencyCode, status: 'ACTIVE'
          }, select: { id: true } })
          if (!currency) throw new RpcFault('INVALID_REQUEST')
        }
        const row = await tx.ledgerAccount.create({ data: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          code: input.code, name: input.name.trim(), normalizedName: input.name.trim().toLowerCase(),
          type: input.type, normalBalance: input.normalBalance,
          currencyPolicy: input.currencyPolicy, currencyCode: input.currencyCode ?? null,
          parentLedgerAccountId: input.parentLedgerAccountId ?? null,
          hierarchyDepth, status: 'DRAFT', isPostable: input.isPostable,
          isControlAccount: false, isSystemProtected: false,
          allowManualPosting: true, allowAutomaticPosting: false,
          requiresPartyAccount: false, requiresBankReconciliation: false,
          isCashAccount: false, isBankAccount: false, isTaxAccount: false,
          createdById: actor.userId, updatedById: actor.userId,
          originDeviceId: actor.deviceId
        }, select: accountSelect })
        await appendAccountingAudit(tx, actor, { legalEntityId: input.legalEntityId,
          actionCode: 'LEDGER_ACCOUNT_DRAFT', resourceType: 'LEDGER_ACCOUNT',
          resourceId: row.id, afterVersion: row.version,
          fields: ['code','name','type','normalBalance','currencyPolicy','status'] })
        return record(row)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return accountingFailure(error) }
  }
}
