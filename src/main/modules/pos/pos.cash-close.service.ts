// src\main\modules\pos\pos.cash-close.service.ts
import { createHash } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type {
  PosCashClosePreviewRequest, PosCashCountRequest, PosCashFinalizeRequest,
  PosCashClosePreview, PosCashCloseRecord
} from '../../../shared/contracts/pos/pos-cash-close'
import {
  isPosCashClosePreviewRequest, isPosCashCountRequest, isPosCashFinalizeRequest
} from '../../../shared/contracts/pos/pos-cash-close'
import { authorizePos, POS_PERMISSIONS } from './pos.access'
import { readPosCashLedger, requirePosCashSession } from './pos.cash.ledger'
import { appendPosCashAudit } from './pos.cash.audit'

type Tx = Prisma.TransactionClient
function mapFault(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002' || error.code === 'P2034') throw new RpcFault('CONFLICT')
    if (error.code === 'P2003' || error.code === 'P2025') throw new RpcFault('INVALID_REQUEST')
  }
  throw error
}
function closeRecord(row: {
  id: string; posSessionId: string; currencyCode: string; status: string;
  varianceStatus: string; expectedCashMinor: bigint; countedCashMinor: bigint | null;
  varianceMinor: bigint | null; sourceMovementSequence: bigint | null;
  requiresApproval: boolean; version: number; finalizedAt: Date | null
}): PosCashCloseRecord {
  return {
    id: row.id, posSessionId: row.posSessionId, currencyCode: row.currencyCode,
    status: row.status, varianceStatus: row.varianceStatus,
    expectedCashMinor: row.expectedCashMinor.toString(),
    countedCashMinor: row.countedCashMinor?.toString() ?? null,
    varianceMinor: row.varianceMinor?.toString() ?? null,
    sourceMovementSequence: row.sourceMovementSequence?.toString() ?? null,
    requiresApproval: row.requiresApproval, version: row.version,
    finalizedAt: row.finalizedAt?.toISOString() ?? null
  }
}
async function sourceGuard(tx: Tx, tenantId: string, posSessionId: string,
  salesInvoiceCount: number, refundCount: number, offline: boolean): Promise<string[]> {
  const blockers: string[] = []
  if (offline) blockers.push('OFFLINE_SESSION_NOT_SUPPORTED')
  if (salesInvoiceCount !== 0 || refundCount !== 0) blockers.push('SALES_OR_REFUNDS_REQUIRE_SETTLEMENT')
  const [payments, invoices] = await Promise.all([
    tx.payment.count({ where: { tenantId, posSessionId } }),
    tx.salesInvoice.count({ where: { tenantId, posSessionId } })
  ])
  if (payments !== 0 || invoices !== 0) blockers.push('LINKED_PAYMENTS_OR_INVOICES_REQUIRE_SETTLEMENT')
  return blockers
}
export const posCashCloseService = {
  async preview(context: RpcContext, input: PosCashClosePreviewRequest): Promise<PosCashClosePreview> {
    if (!isPosCashClosePreviewRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePos(context, POS_PERMISSIONS.CASH_VIEW, input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    const { session, terminal, currencyCode } = await requirePosCashSession(db, actor, input)
    const ledger = await readPosCashLedger(db, actor, input, session, currencyCode)
    const [existing, blockers] = await Promise.all([
      db.posSessionClose.findFirst({ where: {
        tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId, posSessionId: session.id, currencyCode
      } }),
      sourceGuard(db, actor.tenantId, session.id, session.salesInvoiceCount,
        session.refundCount, session.isOfflineSession)
    ])
    if (terminal.status !== 'ACTIVE') blockers.push('TERMINAL_NOT_ACTIVE')
    if (!['OPEN', 'SUSPENDED', 'CLOSING'].includes(session.status)) blockers.push('SESSION_NOT_CLOSABLE')
    if (terminal.requiresCloseApproval) blockers.push('REQUIRES_GENUINE_APPROVAL')
    if (existing && existing.varianceMinor !== 0n) blockers.push('UNRESOLVED_CASH_VARIANCE')
    const canCount = (session.status === 'OPEN' || session.status === 'SUSPENDED') &&
      existing === null && terminal.status === 'ACTIVE' &&
      blockers.every(b => b === 'REQUIRES_GENUINE_APPROVAL')
    const canFinalize = session.status === 'CLOSING' && existing?.status === 'COUNTED' &&
      existing.varianceStatus === 'BALANCED' && !existing.requiresApproval && blockers.length === 0 &&
      existing.sourceMovementSequence === session.lastMovementSequence &&
      existing.sourceEventWatermark === ledger.summary.lastEventId &&
      existing.expectedCashMinor.toString() === ledger.summary.expectedCashMinor
    return {
      sessionStatus: session.status, sessionVersion: session.version,
      ledger: ledger.summary, close: existing ? closeRecord(existing) : null,
      canCount, canFinalize, blockers
    }
  },
  async count(context: RpcContext, input: PosCashCountRequest): Promise<PosCashCloseRecord> {
    if (!isPosCashCountRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePos(context, POS_PERMISSIONS.CASH_CLOSE, input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx) => {
        const { session, terminal, currencyCode } = await requirePosCashSession(tx, actor, input)
        const replay = await tx.posSessionClose.findFirst({ where: {
          tenantId: actor.tenantId, branchId: input.branchId, idempotencyKey: input.idempotencyKey
        } })
        if (replay) {
          if (replay.legalEntityId !== input.legalEntityId || replay.posSessionId !== session.id ||
            replay.currencyCode !== currencyCode || replay.countedById !== actor.userId ||
            replay.originDeviceId !== actor.deviceId || replay.countedCashMinor !== BigInt(input.countedCashMinor)) {
            throw new RpcFault('CONFLICT')
          }
          return closeRecord(replay)
        }
        if (!['OPEN', 'SUSPENDED'].includes(session.status) || session.version !== input.sessionVersion ||
          terminal.status !== 'ACTIVE' || terminal.deviceId !== actor.deviceId ||
          await tx.posSessionClose.count({ where: {
            tenantId: actor.tenantId, posSessionId: session.id
          } }) !== 0) throw new RpcFault('CONFLICT')
        const blockers = await sourceGuard(tx, actor.tenantId, session.id,
          session.salesInvoiceCount, session.refundCount, session.isOfflineSession)
        if (blockers.length) throw new RpcFault('CONFLICT')
        const ledger = await readPosCashLedger(tx, actor, input, session, currencyCode)
        const expected = BigInt(ledger.summary.expectedCashMinor)
        const counted = BigInt(input.countedCashMinor)
        const variance = counted - expected
        const varianceStatus = variance === 0n ? 'BALANCED' :
          variance < 0n ? 'SHORTAGE' : 'OVERAGE'
        const requiresApproval = terminal.requiresCloseApproval || variance !== 0n
        const now = new Date()
        const changed = await tx.posSession.updateMany({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, id: session.id,
          version: input.sessionVersion, status: session.status,
          lastMovementSequence: session.lastMovementSequence
        }, data: {
          status: 'CLOSING', closingRequestedAt: now, closingRequestedById: actor.userId,
          allowNewSales: false, allowCashDrawerAccess: false,
          closingCurrencyCount: 1, version: { increment: 1 }, updatedById: actor.userId
        } })
        if (changed.count !== 1) throw new RpcFault('CONFLICT')
        const calculationHash = createHash('sha256').update(JSON.stringify({
          sessionId: session.id, currencyCode, sequence: ledger.summary.lastMovementSequence,
          expected: expected.toString(), counted: counted.toString(),
          lastEventId: ledger.summary.lastEventId
        })).digest('hex')
        const row = await tx.posSessionClose.create({ data: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, posTerminalId: terminal.id, posSessionId: session.id,
          currencyCode, closeBatchKey: `${session.id}:${currencyCode}`,
          status: 'COUNTED', varianceStatus,
          openingFloatMinor: BigInt(ledger.summary.openingFloatMinor),
          cashInMinor: BigInt(ledger.summary.cashInMinor),
          cashOutMinor: BigInt(ledger.summary.cashOutMinor),
          cashDropsMinor: BigInt(ledger.summary.cashDropsMinor),
          cashSalesMinor: 0n, cashRefundsMinor: 0n,
          expectedCashMinor: expected, countedCashMinor: counted,
          varianceMinor: variance, unresolvedVarianceMinor: variance < 0n ? -variance : variance,
          movementCount: BigInt(ledger.rows.length),
          sourceMovementSequence: session.lastMovementSequence,
          sourceEventWatermark: ledger.summary.lastEventId,
          lastSourceMovementId: ledger.summary.lastMovementId,
          lastSourceMovementAt: ledger.rows.at(-1)?.occurredAt ?? null,
          calculationHash, calculationVersion: 1,
          requiresApproval, varianceRequiresApproval: variance !== 0n,
          countedById: actor.userId, countedAt: now, createdById: actor.userId,
          updatedById: actor.userId, originDeviceId: actor.deviceId,
          idempotencyKey: input.idempotencyKey
        } })
        await appendPosCashAudit(tx, actor, {
          legalEntityId: input.legalEntityId, branchId: input.branchId,
          actionCode: 'POS_CASH_COUNT', resourceType: 'POS_SESSION_CLOSE',
          resourceId: row.id, beforeVersion: null, afterVersion: row.version,
          beforeStatus: null, afterStatus: row.status,
          fields: ['status', 'currencyCode', 'countedCashMinor', 'expectedCashMinor',
            'varianceMinor', 'sourceMovementSequence', 'idempotencyKey']
        })
        return closeRecord(row)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapFault(error) }
  },
  async finalize(context: RpcContext, input: PosCashFinalizeRequest): Promise<PosCashCloseRecord> {
    if (!isPosCashFinalizeRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePos(context, POS_PERMISSIONS.CASH_CLOSE, input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx) => {
        const { session, terminal, currencyCode } = await requirePosCashSession(tx, actor, input)
        const close = await tx.posSessionClose.findFirst({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, posSessionId: session.id, currencyCode
        } })
        if (!close || close.status !== 'COUNTED' || close.version !== input.closeVersion ||
          close.requiresApproval || close.varianceStatus !== 'BALANCED' ||
          close.varianceMinor !== 0n || close.countedCashMinor !== close.expectedCashMinor ||
          session.status !== 'CLOSING' || session.version !== input.sessionVersion ||
          terminal.status !== 'ACTIVE' || terminal.deviceId !== actor.deviceId ||
          terminal.requiresCloseApproval || close.sourceMovementSequence !== session.lastMovementSequence) {
          throw new RpcFault('CONFLICT')
        }
        const blockers = await sourceGuard(tx, actor.tenantId, session.id,
          session.salesInvoiceCount, session.refundCount, session.isOfflineSession)
        if (blockers.length) throw new RpcFault('CONFLICT')
        const ledger = await readPosCashLedger(tx, actor, input, session, currencyCode)
        if (close.expectedCashMinor.toString() !== ledger.summary.expectedCashMinor ||
          close.movementCount !== BigInt(ledger.rows.length) ||
          close.sourceEventWatermark !== ledger.summary.lastEventId ||
          close.lastSourceMovementId !== ledger.summary.lastMovementId) throw new RpcFault('CONFLICT')
        const now = new Date()
        const changed = await tx.posSessionClose.updateMany({ where: {
          tenantId: actor.tenantId, id: close.id, version: close.version,
          status: 'COUNTED', varianceStatus: 'BALANCED', requiresApproval: false,
          expectedCashMinor: close.expectedCashMinor,
          countedCashMinor: close.countedCashMinor
        }, data: {
          status: 'FINALIZED', finalizedAt: now, finalizedById: actor.userId,
          lastReconciledAt: now, updatedById: actor.userId, version: { increment: 1 }
        } })
        if (changed.count !== 1) throw new RpcFault('CONFLICT')
        const sessionChanged = await tx.posSession.updateMany({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, id: session.id, status: 'CLOSING',
          version: input.sessionVersion, lastMovementSequence: session.lastMovementSequence
        }, data: {
          status: 'CLOSED', closedAt: now, closedById: actor.userId,
          lastReconciledAt: now, allowCashDrawerAccess: false, allowNewSales: false,
          finalizedCurrencyCount: 1, version: { increment: 1 }, updatedById: actor.userId
        } })
        if (sessionChanged.count !== 1) throw new RpcFault('CONFLICT')
        const terminalChanged = await tx.posTerminal.updateMany({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, id: terminal.id,
          status: 'ACTIVE', deviceId: actor.deviceId, version: terminal.version
        }, data: {
          lastSessionClosedAt: now, version: { increment: 1 }, updatedById: actor.userId
        } })
        if (terminalChanged.count !== 1) throw new RpcFault('CONFLICT')
        await appendPosCashAudit(tx, actor, {
          legalEntityId: input.legalEntityId, branchId: input.branchId,
          actionCode: 'POS_SESSION_FINALIZE', resourceType: 'POS_SESSION',
          resourceId: session.id, beforeVersion: input.sessionVersion,
          afterVersion: input.sessionVersion + 1, beforeStatus: 'CLOSING', afterStatus: 'CLOSED',
          fields: ['status', 'closedAt', 'closedById', 'lastReconciledAt', 'finalizedCurrencyCount']
        })
        const result = await tx.posSessionClose.findFirst({ where: {
          tenantId: actor.tenantId, id: close.id
        } })
        if (!result) throw new RpcFault('CONFLICT')
        return closeRecord(result)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapFault(error) }
  }
}
