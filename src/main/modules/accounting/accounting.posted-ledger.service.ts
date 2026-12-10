// src/main/modules/accounting/accounting.posted-ledger.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { ACCOUNTING_PERMISSIONS, authorizeAccounting, requireAccountingDevice } from './accounting.access'
import { isPostedLedgerListRequest, isPostedLedgerGetRequest } from
  '../../../shared/contracts/accounting/accounting-posted-ledger'
import type { PostedLedgerItem, PostedLedgerListRequest, PostedLedgerListResult,
  PostedLedgerGetRequest, PostedLedgerGetResult, PostedLedgerLine } from
  '../../../shared/contracts/accounting/accounting-posted-ledger'

const entrySelect = { id: true, entryCode: true, description: true, sourceType: true,
  sourceDocumentNumber: true, accountingDate: true, baseCurrencyCode: true,
  status: true, baseDebitMinor: true, baseCreditMinor: true, lineCount: true,
  postedAt: true, postedById: true, postingHash: true
} as const satisfies Prisma.JournalEntrySelect
const lineSelect = { id: true, lineNumber: true, accountCodeSnapshot: true,
  accountNameSnapshot: true, currencyCode: true, baseDebitMinor: true, baseCreditMinor: true,
  debitMinor: true, creditMinor: true
} as const satisfies Prisma.JournalLineSelect
function mapEntry(row: Prisma.JournalEntryGetPayload<{ select: typeof entrySelect }>): PostedLedgerItem {
  if (!row.postedAt || (row.status !== 'POSTED' && row.status !== 'REVERSED'))
    throw new RpcFault('CONFLICT')
  return { id: row.id, entryCode: row.entryCode, description: row.description,
    sourceType: row.sourceType, sourceDocumentNumber: row.sourceDocumentNumber,
    accountingDate: row.accountingDate.toISOString(), baseCurrencyCode: row.baseCurrencyCode,
    status: row.status, baseDebitMinor: row.baseDebitMinor.toString(),
    baseCreditMinor: row.baseCreditMinor.toString(), lineCount: row.lineCount,
    postedAt: row.postedAt.toISOString(),
    hasPostingEvidence: !!row.postingHash && !!row.postedById }
}
function mapLine(row: Prisma.JournalLineGetPayload<{ select: typeof lineSelect }>): PostedLedgerLine {
  return { id: row.id, lineNumber: row.lineNumber, accountCode: row.accountCodeSnapshot,
    accountName: row.accountNameSnapshot, currencyCode: row.currencyCode,
    debitMinor: row.debitMinor.toString(), creditMinor: row.creditMinor.toString(),
    baseDebitMinor: row.baseDebitMinor.toString(), baseCreditMinor: row.baseCreditMinor.toString() }
}
export const accountingPostedLedgerService = {
  async list(ctx: RpcContext, input: PostedLedgerListRequest): Promise<PostedLedgerListResult> {
    if (!isPostedLedgerListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.JOURNALS_VIEW, input.legalEntityId)
    const db = await connectDatabase()
    await requireAccountingDevice(db, actor, input.legalEntityId, input.branchId)
    const where: Prisma.JournalEntryWhereInput = {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId, branchId: input.branchId,
      status: { in: ['POSTED','REVERSED'] }, postedAt: { not: null },
      ...(input.sourceType ? { sourceType: input.sourceType } : {}),
      ...(input.from || input.before ? { accountingDate: {
        ...(input.from ? { gte: new Date(input.from) } : {}),
        ...(input.before ? { lt: new Date(input.before) } : {})
      } } : {})
    }
    if (input.cursorId) {
      const anchor = await db.journalEntry.findFirst({ where: { ...where,
        id: input.cursorId }, select: { id: true } })
      if (!anchor) throw new RpcFault('INVALID_REQUEST')
    }
    const rows = await db.journalEntry.findMany({ where, select: entrySelect,
      orderBy: [{ accountingDate: 'desc' }, { id: 'desc' }],
      ...(input.cursorId ? { cursor: { id: input.cursorId }, skip: 1 } : {}),
      take: input.pageSize + 1 })
    const hasMore = rows.length > input.pageSize
    const items = rows.slice(0, input.pageSize).map(mapEntry)
    return { items, hasMore, nextCursorId: hasMore ? items[items.length - 1]?.id ?? null : null }
  },
  async get(ctx: RpcContext, input: PostedLedgerGetRequest): Promise<PostedLedgerGetResult | null> {
    if (!isPostedLedgerGetRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.JOURNALS_VIEW, input.legalEntityId)
    const db = await connectDatabase()
    await requireAccountingDevice(db, actor, input.legalEntityId, input.branchId)
    const entry = await db.journalEntry.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId, branchId: input.branchId,
      id: input.journalEntryId, status: { in: ['POSTED','REVERSED'] }, postedAt: { not: null }
    }, select: entrySelect })
    if (!entry) return null
    const rows = await db.journalLine.findMany({ where: {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId, journalEntryId: entry.id
    }, select: lineSelect, orderBy: [{ lineNumber: 'asc' }, { id: 'asc' }],
      skip: (input.linePage - 1) * input.linePageSize, take: input.linePageSize + 1 })
    return { entry: mapEntry(entry), lines: rows.slice(0, input.linePageSize).map(mapLine),
      linePage: input.linePage, linePageSize: input.linePageSize,
      hasMoreLines: rows.length > input.linePageSize }
  }
}
