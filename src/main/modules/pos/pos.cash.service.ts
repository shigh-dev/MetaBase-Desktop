// src\main\modules\pos\pos.cash.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type {
  PosCashSummaryRequest, PosCashListRequest, PosCashPostManualRequest,
  PosCashSummary, PosCashListResult, PosCashMovementRecord
} from '../../../shared/contracts/pos/pos-cash'
import {
  isPosCashSummaryRequest, isPosCashListRequest, isPosCashPostManualRequest
} from '../../../shared/contracts/pos/pos-cash'
import { authorizePos, POS_PERMISSIONS } from './pos.access'
import { requirePosCashSession, readPosCashLedger } from './pos.cash.ledger'
import type { PosCashRow } from './pos.cash.ledger'
import { appendPosCashAudit } from './pos.cash.audit'

function mapFault(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002' || error.code === 'P2034') throw new RpcFault('CONFLICT')
    if (error.code === 'P2003' || error.code === 'P2025') throw new RpcFault('INVALID_REQUEST')
  }
  throw error
}
function present(row: PosCashRow): PosCashMovementRecord {
  return {
    id: row.id, posSessionId: row.posSessionId, currencyCode: row.currencyCode,
    movementSequence: row.movementSequence.toString(), type: row.type,
    direction: row.direction, status: row.status, amountMinor: row.amountMinor.toString(),
    occurredAt: row.occurredAt.toISOString(), referenceNumber: row.referenceNumber
  }
}
export const posCashService = {
  async summary(context: RpcContext, input: PosCashSummaryRequest): Promise<PosCashSummary> {
    if (!isPosCashSummaryRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePos(context, POS_PERMISSIONS.CASH_VIEW, input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    const { session, currencyCode } = await requirePosCashSession(db, actor, input)
    return (await readPosCashLedger(db, actor, input, session, currencyCode)).summary
  },
  async list(context: RpcContext, input: PosCashListRequest): Promise<PosCashListResult> {
    if (!isPosCashListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePos(context, POS_PERMISSIONS.CASH_VIEW, input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    const { session, currencyCode } = await requirePosCashSession(db, actor, input)
    const ledger = await readPosCashLedger(db, actor, input, session, currencyCode)
    return {
      items: ledger.rows.slice((input.page - 1) * input.pageSize, input.page * input.pageSize).map(present),
      page: input.page, pageSize: input.pageSize, total: ledger.rows.length
    }
  },
  async postManual(context: RpcContext, input: PosCashPostManualRequest): Promise<PosCashMovementRecord> {
    if (!isPosCashPostManualRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePos(context, POS_PERMISSIONS.CASH_MANAGE, input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx) => {
        const { session, terminal, currencyCode } = await requirePosCashSession(tx, actor, input)
        const replay = await tx.cashDrawerMovement.findFirst({ where: {
          tenantId: actor.tenantId, branchId: input.branchId,
          idempotencyKey: input.idempotencyKey
        } })
        if (replay) {
          if (replay.legalEntityId !== input.legalEntityId ||
            replay.posSessionId !== session.id || replay.posTerminalId !== terminal.id ||
            replay.currencyCode !== currencyCode || replay.type !== input.type ||
            replay.amountMinor !== BigInt(input.amountMinor) ||
            replay.actorUserId !== actor.userId || replay.originDeviceId !== actor.deviceId ||
            replay.referenceNumber !== (input.referenceNumber ?? null) ||
            replay.reasonCode !== (input.reasonCode ?? null) || replay.status !== 'POSTED') {
            throw new RpcFault('CONFLICT')
          }
          return {
            id: replay.id, posSessionId: replay.posSessionId, currencyCode: replay.currencyCode,
            movementSequence: replay.movementSequence.toString(), type: replay.type,
            direction: replay.direction, status: replay.status,
            amountMinor: replay.amountMinor.toString(), occurredAt: replay.occurredAt.toISOString(),
            referenceNumber: replay.referenceNumber
          }
        }
        if (session.status !== 'OPEN' || !session.allowCashDrawerAccess ||
          terminal.status !== 'ACTIVE' || terminal.deviceId !== actor.deviceId) {
          throw new RpcFault('CONFLICT')
        }
        const ledger = await readPosCashLedger(tx, actor, input, session, currencyCode)
        if (input.type === 'OPENING_FLOAT' && ledger.rows.length > 0) throw new RpcFault('CONFLICT')
        const amount = BigInt(input.amountMinor)
        const incoming = input.type === 'OPENING_FLOAT' || input.type === 'CASH_IN'
        const available = BigInt(ledger.summary.expectedCashMinor)
        if (!incoming && available < amount) throw new RpcFault('CONFLICT')
        if (incoming && available + amount > 9223372036854775807n) throw new RpcFault('CONFLICT')
        if (session.lastMovementSequence >= 9223372036854775807n) throw new RpcFault('CONFLICT')
        const next = session.lastMovementSequence + 1n
        const now = new Date()
        const changed = await tx.posSession.updateMany({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, id: session.id, posTerminalId: terminal.id,
          version: session.version, status: 'OPEN', allowCashDrawerAccess: true,
          lastMovementSequence: session.lastMovementSequence,
          postedCashMovementCount: session.postedCashMovementCount
        }, data: {
          lastMovementSequence: next, postedCashMovementCount: { increment: 1 },
          expectedCashMovementCount: { increment: 1 }, lastCashMovementAt: now,
          version: { increment: 1 }, updatedById: actor.userId,
          ...(input.type === 'OPENING_FLOAT' ? {
            openingCashSummarySnapshot: {
              source: 'POS_OPENING_FLOAT_LEDGER_V1',
              currencies: [{ currencyCode, amountMinor: input.amountMinor }]
            }, expectedCurrencyCount: 1, openingCashSummaryVersion: { increment: 1 }
          } : {})
        } })
        if (changed.count !== 1) throw new RpcFault('CONFLICT')
        const movement = await tx.cashDrawerMovement.create({ data: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, posTerminalId: terminal.id, posSessionId: session.id,
          currencyCode, movementKey: `${session.id}:${next.toString()}`,
          movementSequence: next, type: input.type,
          direction: incoming ? 'IN' : 'OUT', status: 'POSTED',
          source: input.type === 'OPENING_FLOAT' ? 'OPENING' : 'MANUAL',
          amountMinor: amount, occurredAt: now, effectiveAt: now, postedAt: now,
          actorUserId: actor.userId, originDeviceId: actor.deviceId,
          idempotencyKey: input.idempotencyKey,
          referenceNumber: input.referenceNumber ?? null, reasonCode: input.reasonCode ?? null,
          cashDrawerOpenRequired: true, requiresApproval: false
        } })
        await appendPosCashAudit(tx, actor, {
          legalEntityId: input.legalEntityId, branchId: input.branchId,
          actionCode: 'POS_CASH_MOVEMENT_POST', resourceType: 'CASH_DRAWER_MOVEMENT',
          resourceId: movement.id, beforeVersion: null, afterVersion: 1,
          beforeStatus: null, afterStatus: movement.status,
          fields: ['type', 'amountMinor', 'currencyCode', 'status', 'movementSequence', 'idempotencyKey']
        })
        return {
          id: movement.id, posSessionId: movement.posSessionId,
          currencyCode: movement.currencyCode,
          movementSequence: movement.movementSequence.toString(), type: movement.type,
          direction: movement.direction, status: movement.status,
          amountMinor: movement.amountMinor.toString(), occurredAt: movement.occurredAt.toISOString(),
          referenceNumber: movement.referenceNumber
        }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapFault(error) }
  }
}
