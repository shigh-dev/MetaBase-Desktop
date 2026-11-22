// src\main\modules\pos\pos.cash.ledger.ts
import { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { PosActor } from './pos.access'
import type { PosCashSummary } from '../../../shared/contracts/pos/pos-cash'
import { requirePosDevice } from './pos.terminals.service'

type Tx = Prisma.TransactionClient
const movementSelect = {
  id: true, eventId: true, tenantId: true, posSessionId: true, posTerminalId: true,
  currencyCode: true, movementSequence: true, type: true, direction: true,
  status: true, source: true, amountMinor: true, occurredAt: true, postedAt: true,
  referenceNumber: true, originDeviceId: true, actorUserId: true,
  paymentId: true, refundId: true, salesInvoiceId: true, salesReturnId: true,
  reversesMovementId: true
} as const satisfies Prisma.CashDrawerMovementSelect
export type PosCashRow = Prisma.CashDrawerMovementGetPayload<{ select: typeof movementSelect }>
export interface PosCashLedger {
  readonly rows: readonly PosCashRow[]
  readonly summary: PosCashSummary
}
export interface PosCashSessionScope {
  readonly legalEntityId: string
  readonly branchId: string
  readonly posSessionId: string
}
export async function requirePosCashSession(tx: Tx, actor: PosActor,
  scope: PosCashSessionScope) {
  await requirePosDevice(tx, actor, scope.legalEntityId, scope.branchId)
  const session = await tx.posSession.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: scope.legalEntityId,
    branchId: scope.branchId, id: scope.posSessionId,
    cashierUserId: actor.userId, cashierMembershipId: actor.membershipId,
    originDeviceId: actor.deviceId, isOfflineSession: false
  } })
  if (!session) throw new RpcFault('ACCESS_DENIED')
  const terminal = await tx.posTerminal.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: scope.legalEntityId,
    branchId: scope.branchId, id: session.posTerminalId,
    deviceId: actor.deviceId, requiresDeviceBinding: true,
    isOfflineEnabled: false, allowMultipleOpenSessions: false,
    allowsCashPayments: true
  } })
  if (!terminal || !terminal.defaultCurrencyCode ||
    (terminal.defaultCurrencyCode !== 'AFN' && terminal.defaultCurrencyCode !== 'USD')) {
    throw new RpcFault('CONFLICT')
  }
  const currency = await tx.currency.findFirst({ where: {
    code: terminal.defaultCurrencyCode, status: 'ACTIVE'
  }, select: { code: true } })
  if (!currency) throw new RpcFault('CONFLICT')
  return { session, terminal, currencyCode: terminal.defaultCurrencyCode }
}
export async function readPosCashLedger(tx: Tx, actor: PosActor,
  scope: PosCashSessionScope, session: {
    readonly id: string
    readonly posTerminalId: string
    readonly lastMovementSequence: bigint
    readonly postedCashMovementCount: bigint
    readonly expectedCashMovementCount: bigint
  }, currencyCode: string): Promise<PosCashLedger> {
  const rows = await tx.cashDrawerMovement.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: scope.legalEntityId,
    branchId: scope.branchId, posSessionId: session.id
  }, select: movementSelect, orderBy: [{ movementSequence: 'asc' }, { id: 'asc' }], take: 10001 })
  if (rows.length > 10000 || session.lastMovementSequence !== BigInt(rows.length) ||
    session.postedCashMovementCount !== BigInt(rows.length) ||
    session.expectedCashMovementCount !== BigInt(rows.length)) throw new RpcFault('CONFLICT')
  let opening = 0n
  let cashIn = 0n
  let cashOut = 0n
  let drops = 0n
  let balance = 0n
  const maximum = 9223372036854775807n
  for (const [i, row] of rows.entries()) {
    const expectedDirection = row.type === 'OPENING_FLOAT' || row.type === 'CASH_IN'
      ? 'IN' : row.type === 'CASH_OUT' || row.type === 'CASH_DROP' ? 'OUT' : null
    if (row.posTerminalId !== session.posTerminalId || row.currencyCode !== currencyCode ||
      row.movementSequence !== BigInt(i + 1) || row.status !== 'POSTED' ||
      row.direction !== expectedDirection || row.amountMinor <= 0n ||
      row.postedAt === null || row.originDeviceId !== actor.deviceId ||
      row.actorUserId !== actor.userId || row.paymentId !== null ||
      row.refundId !== null || row.salesInvoiceId !== null || row.salesReturnId !== null ||
      row.reversesMovementId !== null ||
      (row.type === 'OPENING_FLOAT' && (i !== 0 || row.source !== 'OPENING')) ||
      (row.type !== 'OPENING_FLOAT' && row.source !== 'MANUAL')) {
      throw new RpcFault('CONFLICT')
    }
    if (row.type === 'OPENING_FLOAT') opening += row.amountMinor
    if (row.type === 'CASH_IN') cashIn += row.amountMinor
    if (row.type === 'CASH_OUT') cashOut += row.amountMinor
    if (row.type === 'CASH_DROP') drops += row.amountMinor
    balance += row.direction === 'IN' ? row.amountMinor : -row.amountMinor
    if (balance < 0n || balance > maximum) throw new RpcFault('CONFLICT')
  }
  const last = rows.at(-1)
  return { rows, summary: {
    posSessionId: session.id, currencyCode,
    openingFloatMinor: opening.toString(), cashInMinor: cashIn.toString(),
    cashOutMinor: cashOut.toString(), cashDropsMinor: drops.toString(),
    expectedCashMinor: balance.toString(), movementCount: rows.length.toString(),
    lastMovementSequence: session.lastMovementSequence.toString(),
    lastMovementId: last?.id ?? null, lastEventId: last?.eventId ?? null,
    postingSupported: true
  } }
}
