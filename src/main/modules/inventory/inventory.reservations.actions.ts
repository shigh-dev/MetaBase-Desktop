import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isStockReservationSourceCommand } from '../../../shared/contracts/stock-reservations'
import type { StockReservationSourceCommand, StockReservationRecord } from '../../../shared/contracts/stock-reservations'
import { inventoryReadTenant } from './inventory.movements.service'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from './inventory.permission-definitions'
import { verifyInventoryTransferHoldSource, getIssuedTransferHoldLine } from './inventory.reservations.sources'
import { assertInventoryHoldEligibility } from './inventory.reservations.eligibility'
import { refreshInventoryProjectedHolds } from './inventory.balances.projection'
import { reservationSelect, reservationToRecord } from './inventory.reservations.data'
import { appendInventoryHoldAudit } from './inventory.holds.audit'
import type { AuthorizedInventoryActor } from './inventory.permission-definitions'

function sameReservation(row: {
  tenantId: string; legalEntityId: string; branchId: string; warehouseId: string;
  storageLocationId: string | null; storageBinId: string | null;
  productId: string; productVariantId: string; unitId: string; lotId: string | null;
  serialNumberId: string | null; reservationKey: string; sourceType: string;
  sourceDocumentId: string; sourceLineKey: string; sourceEventId: string | null;
  quantityScale: number; reservedQuantityScaled: bigint; baseQuantityScale: number;
  baseReservedQuantityScaled: bigint; allowPartialFulfillment: boolean; isHardReservation: boolean
}, command: StockReservationSourceCommand): boolean {
  return row.tenantId === command.tenantId && row.legalEntityId === command.legalEntityId &&
    row.branchId === command.branchId && row.warehouseId === command.warehouseId &&
    row.storageLocationId === (command.storageLocationId ?? null) &&
    row.storageBinId === (command.storageBinId ?? null) &&
    row.productId === command.productId && row.productVariantId === command.productVariantId &&
    row.unitId === command.unitId && row.lotId === (command.lotId ?? null) &&
    row.serialNumberId === (command.serialNumberId ?? null) &&
    row.reservationKey === command.reservationKey && row.sourceType === command.sourceType &&
    row.sourceDocumentId === command.sourceDocumentId && row.sourceLineKey === command.sourceLineKey &&
    row.sourceEventId === command.sourceEventId && row.quantityScale === command.quantityScale &&
    row.reservedQuantityScaled === BigInt(command.reservedQuantityScaled) &&
    row.baseQuantityScale === command.baseQuantityScale &&
    row.baseReservedQuantityScaled === BigInt(command.baseReservedQuantityScaled) &&
    row.allowPartialFulfillment === command.allowPartialFulfillment &&
    row.isHardReservation === command.isHardReservation
}

/** Internal source-bound command; not exposed as a renderer RPC. */
export async function reserveInventoryForApprovedTransfer(
  context: RpcContext, command: StockReservationSourceCommand
): Promise<StockReservationRecord> {
  if (!isStockReservationSourceCommand(command) || command.sourceType !== 'STOCK_TRANSFER' ||
    !command.isHardReservation || command.serialNumberId) throw new RpcFault('INVALID_PAYLOAD')
  const tenantId = await inventoryReadTenant(context)
  const actor = await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.RESERVATIONS_MANAGE,
    command.legalEntityId, command.branchId)
  await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.TRANSFERS_MANAGE,
    command.legalEntityId, command.branchId)
  if (tenantId !== command.tenantId || tenantId !== actor.tenantId) throw new RpcFault('ACCESS_DENIED')
  const db = await connectDatabase()
  try {
    return await db.$transaction(async (tx) => {
      const existing = await tx.stockReservation.findFirst({ where: {
        tenantId, branchId: command.branchId, reservationKey: command.reservationKey
      } })
      if (existing) {
        if (!sameReservation(existing, command)) throw new RpcFault('CONFLICT')
        return reservationToRecord(existing)
      }
      await verifyInventoryTransferHoldSource(tx, {
        ...command, quantityScaled: command.reservedQuantityScaled,
        baseQuantityScaled: command.baseReservedQuantityScaled
      }, 'reservation')
      await assertInventoryHoldEligibility(tx, {
        ...command, quantityScaled: command.reservedQuantityScaled,
        baseQuantityScaled: command.baseReservedQuantityScaled
      })
      const created = await tx.stockReservation.create({ data: {
        tenantId, legalEntityId: command.legalEntityId, branchId: command.branchId,
        warehouseId: command.warehouseId,
        storageLocationId: command.storageLocationId ?? null,
        storageBinId: command.storageBinId ?? null,
        productId: command.productId, productVariantId: command.productVariantId,
        unitId: command.unitId, lotId: command.lotId ?? null,
        serialNumberId: null, reservationKey: command.reservationKey,
        sourceType: 'STOCK_TRANSFER', sourceDocumentId: command.sourceDocumentId,
        sourceLineKey: command.sourceLineKey, sourceEventId: command.sourceEventId,
        status: 'ACTIVE', reservedAt: new Date(),
        reservedQuantityScaled: BigInt(command.reservedQuantityScaled),
        quantityScale: command.quantityScale, baseQuantityScale: command.baseQuantityScale,
        baseReservedQuantityScaled: BigInt(command.baseReservedQuantityScaled),
        allowPartialFulfillment: command.allowPartialFulfillment, isHardReservation: true,
        createdById: actor.userId, originDeviceId: actor.deviceId
      }, select: reservationSelect })
      await refreshInventoryProjectedHolds(tx, command)
      await appendInventoryHoldAudit(tx, actor, {
        resourceType: 'STOCK_RESERVATION', actionCode: 'HOLD_CREATE',
        legalEntityId: command.legalEntityId, branchId: command.branchId,
        warehouseId: command.warehouseId, before: null, after: created,
        changedFields: ['status', 'reservedQuantityScaled']
      })
      return reservationToRecord(created)
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  } catch (error: unknown) {
    if (error instanceof Prisma.PrismaClientKnownRequestError &&
      ['P2002', 'P2034'].includes(error.code)) throw new RpcFault('CONFLICT')
    throw error
  }
}

/** Internal reversal of the hold; no on-hand quantity is altered. */
export async function releaseInventoryTransferReservation(
  context: RpcContext, reservationId: string, expectedVersion: number
): Promise<StockReservationRecord> {
  const tenantId = await inventoryReadTenant(context)
  const db = await connectDatabase()
  return db.$transaction(async (tx) => {
    const row = await tx.stockReservation.findFirst({ where: { tenantId, id: reservationId } })
    if (!row || row.sourceType !== 'STOCK_TRANSFER') throw new RpcFault('INVALID_REQUEST')
    const actor = await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.RESERVATIONS_MANAGE,
      row.legalEntityId, row.branchId)
    await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.TRANSFERS_MANAGE,
      row.legalEntityId, row.branchId)
    if (actor.tenantId !== tenantId || !['ACTIVE', 'PARTIALLY_FULFILLED'].includes(row.status) ||
      row.version !== expectedVersion) throw new RpcFault('CONFLICT')
    const remaining = row.reservedQuantityScaled - row.fulfilledQuantityScaled - row.releasedQuantityScaled
    if (remaining < 0n) throw new RpcFault('CONFLICT')
    const update = await tx.stockReservation.updateMany({ where: {
      tenantId, id: row.id, version: row.version, status: row.status
    }, data: { status: 'RELEASED', releasedQuantityScaled: {
      increment: remaining }, releasedAt: new Date(), updatedById: actor.userId,
      version: { increment: 1 } } })
    if (update.count !== 1) throw new RpcFault('CONFLICT')
    await refreshInventoryProjectedHolds(tx, row)
    const refreshed = await tx.stockReservation.findFirst({
      where: { tenantId, id: row.id }, select: reservationSelect
    })
    if (!refreshed) throw new RpcFault('CONFLICT')
    await appendInventoryHoldAudit(tx, actor, {
      resourceType: 'STOCK_RESERVATION', actionCode: 'HOLD_RELEASE',
      legalEntityId: row.legalEntityId, branchId: row.branchId,
      warehouseId: row.warehouseId, before: row, after: refreshed,
      changedFields: ['status', 'releasedQuantityScaled']
    })
    return reservationToRecord(refreshed)
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
}

/**
 * Called by future source owner after INSERTing the verified issue movement and
 * BEFORE its Balance projection, inside that movement's existing transaction.
 */
export async function consumeTransferReservationInTransaction(
  tx: Prisma.TransactionClient, actor: AuthorizedInventoryActor, movement: {
    id: string; tenantId: string; legalEntityId: string; branchId: string; warehouseId: string;
    sourceDocumentId: string; sourceEventId: string; sourceLineKey: string; movementType: string;
    productId: string; productVariantId: string; unitId: string;
    storageLocationId: string | null; storageBinId: string | null;
    lotId: string | null; serialNumberId: string | null;
    quantityDeltaScaled: bigint; quantityScale: number
  }
): Promise<void> {
  if (movement.movementType !== 'TRANSFER_ISSUE' || movement.quantityDeltaScaled >= 0n) {
    throw new RpcFault('INVALID_REQUEST')
  }
  const approvedLineKey = await getIssuedTransferHoldLine(tx, movement)
  const row = await tx.stockReservation.findFirst({ where: {
    tenantId: movement.tenantId, legalEntityId: movement.legalEntityId,
    branchId: movement.branchId, warehouseId: movement.warehouseId,
    sourceType: 'STOCK_TRANSFER', sourceDocumentId: movement.sourceDocumentId,
    sourceLineKey: approvedLineKey,
    status: { in: ['ACTIVE', 'PARTIALLY_FULFILLED'] }
  } })
  if (!row) return
  if (row.quantityScale !== movement.quantityScale ||
    row.storageLocationId !== movement.storageLocationId ||
    row.storageBinId !== movement.storageBinId ||
    row.productId !== movement.productId ||
    row.productVariantId !== movement.productVariantId ||
    row.unitId !== movement.unitId || row.lotId !== movement.lotId ||
    row.serialNumberId !== movement.serialNumberId) throw new RpcFault('CONFLICT')
  const qty = -movement.quantityDeltaScaled
  const remaining = row.reservedQuantityScaled - row.fulfilledQuantityScaled - row.releasedQuantityScaled
  if (qty > remaining || qty <= 0n || (qty < remaining && !row.allowPartialFulfillment)) {
    throw new RpcFault('CONFLICT')
  }
  const result = await tx.stockReservation.updateMany({
    where: { tenantId: row.tenantId, id: row.id, version: row.version, status: row.status },
    data: { fulfilledQuantityScaled: { increment: qty },
      status: qty === remaining ? 'FULFILLED' : 'PARTIALLY_FULFILLED',
      fulfilledAt: qty === remaining ? new Date() : null, version: { increment: 1 } }
  })
  if (result.count !== 1) throw new RpcFault('CONFLICT')
  const after = await tx.stockReservation.findFirst({ where: {
    tenantId: row.tenantId, id: row.id
  }, select: { id: true, version: true, status: true } })
  if (!after || actor.tenantId !== row.tenantId) throw new RpcFault('CONFLICT')
  await appendInventoryHoldAudit(tx, actor, {
    resourceType: 'STOCK_RESERVATION', actionCode: 'HOLD_FULFILL',
    legalEntityId: row.legalEntityId, branchId: row.branchId,
    warehouseId: row.warehouseId, before: row, after,
    changedFields: ['status', 'fulfilledQuantityScaled']
  })
}
