// src\main\modules\pos\pos.sessions.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import {
  isPosSessionListRequest, isPosSessionIdRequest,
  isPosSessionOpenRequest, isPosSessionTransitionRequest
} from '../../../shared/contracts/pos/pos-sessions'
import type {
  PosSessionListRequest, PosSessionIdRequest, PosSessionOpenRequest,
  PosSessionTransitionRequest, PosSessionRecord, PosSessionListResult
} from '../../../shared/contracts/pos/pos-sessions'
import { POS_PERMISSIONS, authorizePos } from './pos.access'
import type { PosActor } from './pos.access'
import { appendPosAudit } from './pos.audit'
import { requirePosBranch, requirePosDevice, requirePosReferences } from './pos.terminals.service'

type Tx = Prisma.TransactionClient
const sessionSelect = {
  id: true, legalEntityId: true, branchId: true, posTerminalId: true,
  sessionKey: true, sessionNumber: true, shiftNumber: true,
  businessDate: true, status: true, cashierUserId: true,
  version: true, openedAt: true, suspendedAt: true, resumedAt: true,
  allowNewSales: true, allowCashDrawerAccess: true, isOfflineSession: true
} as const satisfies Prisma.PosSessionSelect
type SessionRow = Prisma.PosSessionGetPayload<{ select: typeof sessionSelect }>
const liveStates = ['OPENING', 'OPEN', 'SUSPENDED', 'CLOSING', 'PENDING_APPROVAL'] as const
function serialize(row: SessionRow): PosSessionRecord {
  return { id: row.id, legalEntityId: row.legalEntityId, branchId: row.branchId,
    posTerminalId: row.posTerminalId, sessionKey: row.sessionKey,
    sessionNumber: row.sessionNumber, shiftNumber: row.shiftNumber,
    businessDate: row.businessDate.toISOString().slice(0, 10),
    status: row.status, cashierUserId: row.cashierUserId, version: row.version,
    openedAt: row.openedAt?.toISOString() ?? null,
    suspendedAt: row.suspendedAt?.toISOString() ?? null,
    resumedAt: row.resumedAt?.toISOString() ?? null,
    allowNewSales: row.allowNewSales,
    allowCashDrawerAccess: row.allowCashDrawerAccess,
    isOfflineSession: row.isOfflineSession }
}
function errorMap(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002' || error.code === 'P2034') throw new RpcFault('CONFLICT')
    if (error.code === 'P2003' || error.code === 'P2025') throw new RpcFault('INVALID_REQUEST')
  }
  throw error
}
async function assertTrustedTerminal(tx: Tx, actor: PosActor,
  legalEntityId: string, branchId: string, terminalId: string) {
  const terminal = await tx.posTerminal.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId, branchId,
    id: terminalId, status: 'ACTIVE'
  } })
  if (!terminal || terminal.deviceId !== actor.deviceId ||
    !terminal.requiresDeviceBinding || terminal.isOfflineEnabled ||
    terminal.allowMultipleOpenSessions || !terminal.requiresCashierAuthentication ||
    !terminal.requiresSessionOpening || !terminal.requiresSessionClosing ||
    !terminal.defaultCurrencyCode || !terminal.defaultWarehouseId ||
    !terminal.defaultPriceListId) throw new RpcFault('CONFLICT')
  await requirePosDevice(tx, actor, legalEntityId, branchId)
  return terminal
}
function businessDateFor(timeZone: string): Date {
  let year: string
  let month: string
  let day: string
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone,
      year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
    year = parts.find((part) => part.type === 'year')?.value ?? ''
    month = parts.find((part) => part.type === 'month')?.value ?? ''
    day = parts.find((part) => part.type === 'day')?.value ?? ''
  } catch { throw new RpcFault('INVALID_REQUEST') }
  if (!/^\d{4}$/.test(year) || !/^\d{2}$/.test(month) || !/^\d{2}$/.test(day)) {
    throw new RpcFault('INVALID_REQUEST')
  }
  return new Date(`${year}-${month}-${day}T00:00:00.000Z`)
}

export const posSessionsService = {
  async list(context: RpcContext, input: PosSessionListRequest): Promise<PosSessionListResult> {
    if (!isPosSessionListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePos(context, POS_PERMISSIONS.SESSIONS_VIEW,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, posTerminalId: input.posTerminalId,
      cashierUserId: actor.userId }
    const [total, rows] = await Promise.all([
      db.posSession.count({ where }), db.posSession.findMany({
        where, select: sessionSelect, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize
      })
    ])
    return { items: rows.map(serialize), page: input.page, pageSize: input.pageSize, total }
  },
  async get(context: RpcContext, input: PosSessionIdRequest): Promise<PosSessionRecord | null> {
    if (!isPosSessionIdRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePos(context, POS_PERMISSIONS.SESSIONS_VIEW,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    const row = await db.posSession.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, id: input.posSessionId,
      cashierUserId: actor.userId
    }, select: sessionSelect })
    return row ? serialize(row) : null
  },
  async open(context: RpcContext, input: PosSessionOpenRequest): Promise<PosSessionRecord> {
    if (!isPosSessionOpenRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePos(context, POS_PERMISSIONS.SESSIONS_OPEN,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx) => {
        const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, posTerminalId: input.posTerminalId }
        await requirePosBranch(tx, actor, input.legalEntityId, input.branchId)
        const validatedTerminal = await assertTrustedTerminal(tx, actor, input.legalEntityId,
          input.branchId, input.posTerminalId)
        await requirePosReferences(tx, actor, {
          legalEntityId: input.legalEntityId, branchId: input.branchId,
          defaultWarehouseId: validatedTerminal.defaultWarehouseId!,
          defaultCurrencyCode: validatedTerminal.defaultCurrencyCode!,
          defaultPriceListId: validatedTerminal.defaultPriceListId!
        })
        const previous = await tx.posSession.findFirst({ where: {
          tenantId: actor.tenantId, branchId: input.branchId,
          idempotencyKey: input.idempotencyKey
        }, select: { ...sessionSelect, idempotencyKey: true,
          createdById: true, cashierMembershipId: true, originDeviceId: true } })
        if (previous) {
          if (previous.posTerminalId !== input.posTerminalId ||
            previous.legalEntityId !== input.legalEntityId ||
            previous.createdById !== actor.userId ||
            previous.cashierUserId !== actor.userId ||
            previous.cashierMembershipId !== actor.membershipId ||
            previous.originDeviceId !== actor.deviceId) throw new RpcFault('CONFLICT')
          return serialize(previous)
        }
        const competing = await tx.posSession.count({ where: {
          ...where, status: { in: [...liveStates] }
        } })
        if (competing !== 0) throw new RpcFault('CONFLICT')
        const terminal = await tx.posTerminal.findFirst({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, id: input.posTerminalId
        }, select: { version: true, sessionSequence: true, code: true } })
        if (!terminal || terminal.sessionSequence >= 9223372036854775807n) {
          throw new RpcFault('CONFLICT')
        }
        const next = terminal.sessionSequence + 1n
        const advanced = await tx.posTerminal.updateMany({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, id: input.posTerminalId,
          version: terminal.version, status: 'ACTIVE', sessionSequence: terminal.sessionSequence
        }, data: { sessionSequence: next, version: { increment: 1 },
          lastSessionOpenedAt: new Date(), updatedById: actor.userId } })
        if (advanced.count !== 1) throw new RpcFault('CONFLICT')
        const branch = await requirePosBranch(tx, actor, input.legalEntityId, input.branchId)
        const day = businessDateFor(branch.timeZone)
        const sessionNumber = next.toString()
        const row = await tx.posSession.create({ data: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, posTerminalId: input.posTerminalId,
          sessionKey: `${input.posTerminalId}:${sessionNumber}`,
          sessionNumber, shiftNumber: `${day.toISOString().slice(0, 10)}-${sessionNumber}`,
          businessDate: day, status: 'OPEN', source: 'MANUAL',
          cashierUserId: actor.userId, cashierMembershipId: actor.membershipId,
          openedById: actor.userId, openedAt: new Date(),
          createdById: actor.userId, updatedById: actor.userId,
          originDeviceId: actor.deviceId, idempotencyKey: input.idempotencyKey,
          isOfflineSession: false, isRecoverySession: false,
          allowNewSales: false, allowCashDrawerAccess: true,
          requiresReconciliation: true,
          openingCashSummarySnapshot: { currencies: [], source: 'ZERO_OPENING_CASH_V1' },
          expectedCurrencyCount: 0, closingCurrencyCount: 0,
          finalizedCurrencyCount: 0, expectedCashMovementCount: 0n,
          postedCashMovementCount: 0n
        }, select: sessionSelect })
        await appendPosAudit(tx, actor, {
          legalEntityId: input.legalEntityId, branchId: input.branchId,
          actionCode: 'POS_SESSION_OPEN', resourceType: 'POS_SESSION',
          resourceId: row.id, beforeVersion: null, beforeStatus: null,
          afterVersion: row.version, afterStatus: row.status,
          fields: ['status', 'posTerminalId', 'cashierUserId',
            'businessDate', 'idempotencyKey']
        })
        return serialize(row)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return errorMap(error) }
  },
  async suspend(context: RpcContext, input: PosSessionTransitionRequest): Promise<PosSessionRecord> {
    return this.transition(context, input, 'OPEN', 'SUSPENDED', 'POS_SESSION_SUSPEND')
  },
  async resume(context: RpcContext, input: PosSessionTransitionRequest): Promise<PosSessionRecord> {
    return this.transition(context, input, 'SUSPENDED', 'OPEN', 'POS_SESSION_RESUME')
  },
  async transition(context: RpcContext, input: PosSessionTransitionRequest,
    from: 'OPEN' | 'SUSPENDED', to: 'OPEN' | 'SUSPENDED',
    action: 'POS_SESSION_SUSPEND' | 'POS_SESSION_RESUME'): Promise<PosSessionRecord> {
    if (!isPosSessionTransitionRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePos(context, POS_PERMISSIONS.SESSIONS_MANAGE,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx) => {
        await requirePosBranch(tx, actor, input.legalEntityId, input.branchId)
        const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, id: input.posSessionId,
          cashierUserId: actor.userId, cashierMembershipId: actor.membershipId,
          originDeviceId: actor.deviceId }
        const before = await tx.posSession.findFirst({ where })
        if (!before || before.status !== from || before.version !== input.version ||
          before.isOfflineSession) throw new RpcFault('CONFLICT')
        const validatedTerminal = await assertTrustedTerminal(tx, actor, input.legalEntityId,
          input.branchId, before.posTerminalId)
        if (to === 'OPEN') await requirePosReferences(tx, actor, {
          legalEntityId: input.legalEntityId, branchId: input.branchId,
          defaultWarehouseId: validatedTerminal.defaultWarehouseId!,
          defaultCurrencyCode: validatedTerminal.defaultCurrencyCode!,
          defaultPriceListId: validatedTerminal.defaultPriceListId!
        })
        if (to === 'OPEN') {
          const competing = await tx.posSession.count({ where: {
            tenantId: actor.tenantId, posTerminalId: before.posTerminalId,
            id: { not: before.id }, status: { in: [...liveStates] }
          } })
          if (competing > 0) throw new RpcFault('CONFLICT')
        }
        const changed = await tx.posSession.updateMany({ where: {
          ...where, version: input.version, status: from
        }, data: {
          status: to, updatedById: actor.userId, version: { increment: 1 },
          ...(to === 'SUSPENDED' ? { suspendedById: actor.userId,
            suspendedAt: new Date(), allowNewSales: false,
            allowCashDrawerAccess: false } :
            { resumedById: actor.userId, resumedAt: new Date(),
              allowNewSales: false, allowCashDrawerAccess: true })
        } })
        if (changed.count !== 1) throw new RpcFault('CONFLICT')
        const row = await tx.posSession.findFirst({ where, select: sessionSelect })
        if (!row) throw new RpcFault('CONFLICT')
        await appendPosAudit(tx, actor, {
          legalEntityId: input.legalEntityId, branchId: input.branchId,
          actionCode: action, resourceType: 'POS_SESSION',
          resourceId: row.id, beforeVersion: before.version, beforeStatus: from,
          afterVersion: row.version, afterStatus: to,
          fields: ['status', 'version', 'allowNewSales', 'allowCashDrawerAccess']
        })
        return serialize(row)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return errorMap(error) }
  }
}
