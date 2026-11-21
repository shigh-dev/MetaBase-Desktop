import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isInventoryCode, isInventoryEventKey, isInventoryOneOf, isInventoryScale, isInventoryPositiveInt64,
  isInventoryStockIdentity, isInventoryUuid, isInventoryRecord } from '../../../shared/contracts/inventory-validation'
import { STOCK_ALLOCATION_STRATEGIES } from '../../../shared/contracts/stock-reservations'
import type { StockAllocationStrategy, StockAllocationRecord } from '../../../shared/contracts/stock-reservations'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from './inventory.permission-definitions'
import { inventoryReadTenant } from './inventory.movements.service'
import { verifyInventoryTransferHoldSource, getIssuedTransferHoldLine } from './inventory.reservations.sources'
import type { TransferHoldSource } from './inventory.reservations.sources'
import { assertInventoryHoldEligibility } from './inventory.reservations.eligibility'
import { refreshInventoryProjectedHolds } from './inventory.balances.projection'
import { allocationSelect, allocationToRecord } from './inventory.reservations.data'
import { appendInventoryHoldAudit } from './inventory.holds.audit'
import type { AuthorizedInventoryActor } from './inventory.permission-definitions'

export interface TransferAllocationCommand extends TransferHoldSource {
  readonly allocationKey: string
  readonly strategy: StockAllocationStrategy
}

function validCommand(value: unknown): value is TransferAllocationCommand {
  return isInventoryRecord(value) && isInventoryStockIdentity(value) &&
    isInventoryUuid(value.tenantId) && isInventoryUuid(value.sourceDocumentId) &&
    isInventoryEventKey(value.sourceLineKey) && isInventoryCode(value.allocationKey) &&
    isInventoryOneOf(value.strategy, STOCK_ALLOCATION_STRATEGIES) &&
    isInventoryScale(value.quantityScale) && isInventoryScale(value.baseQuantityScale) &&
    isInventoryPositiveInt64(value.quantityScaled) &&
    isInventoryPositiveInt64(value.baseQuantityScaled) &&
    isInventoryPositiveInt64(value.conversionNumerator) &&
    isInventoryPositiveInt64(value.conversionDenominator) &&
    typeof value.sourceEventId === 'string' && !value.serialNumberId &&
    (value.strategy !== 'SPECIFIC_LOT' || Boolean(value.lotId)) &&
    value.strategy !== 'SPECIFIC_SERIAL'
}

function matchesExisting(row: {
  tenantId: string; legalEntityId: string; branchId: string; warehouseId: string;
  storageLocationId: string | null; storageBinId: string | null;
  productId: string; productVariantId: string; unitId: string; lotId: string | null;
  serialNumberId: string | null; sourceDocumentId: string; sourceLineKey: string;
  sourceEventId: string | null; strategy: string; allocationType: string;
  sourceType: string; quantityScaled: bigint; quantityScale: number;
  baseQuantityScaled: bigint; baseQuantityScale: number;
  conversionNumerator: bigint; conversionDenominator: bigint
}, value: TransferAllocationCommand): boolean {
  return row.tenantId === value.tenantId && row.legalEntityId === value.legalEntityId &&
    row.branchId === value.branchId && row.warehouseId === value.warehouseId &&
    row.storageLocationId === (value.storageLocationId ?? null) &&
    row.storageBinId === (value.storageBinId ?? null) &&
    row.productId === value.productId && row.productVariantId === value.productVariantId &&
    row.unitId === value.unitId && row.lotId === (value.lotId ?? null) &&
    row.serialNumberId === null && row.sourceDocumentId === value.sourceDocumentId &&
    row.sourceLineKey === value.sourceLineKey && row.sourceEventId === value.sourceEventId &&
    row.strategy === value.strategy && row.allocationType === 'TRANSFER' &&
    row.sourceType === 'STOCK_TRANSFER_LINE' &&
    row.quantityScaled === BigInt(value.quantityScaled) && row.quantityScale === value.quantityScale &&
    row.baseQuantityScaled === BigInt(value.baseQuantityScaled) &&
    row.baseQuantityScale === value.baseQuantityScale &&
    row.conversionNumerator === BigInt(value.conversionNumerator) &&
    row.conversionDenominator === BigInt(value.conversionDenominator)
}

/** Backend-only. One hold representation per transfer line, never double-count a reservation. */
export async function allocateInventoryForApprovedTransfer(
  context: RpcContext, command: TransferAllocationCommand
): Promise<StockAllocationRecord> {
  if (!validCommand(command)) throw new RpcFault('INVALID_PAYLOAD')
  const tenantId = await inventoryReadTenant(context)
  const actor = await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.RESERVATIONS_MANAGE,
    command.legalEntityId, command.branchId)
  await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.TRANSFERS_MANAGE,
    command.legalEntityId, command.branchId)
  if (tenantId !== actor.tenantId || command.tenantId !== tenantId) throw new RpcFault('ACCESS_DENIED')
  const db = await connectDatabase()
  try {
    return await db.$transaction(async (tx) => {
      const existing = await tx.stockAllocation.findFirst({ where: {
        tenantId, branchId: command.branchId, allocationKey: command.allocationKey
      } })
      if (existing) {
        if (!matchesExisting(existing, command)) throw new RpcFault('CONFLICT')
        return allocationToRecord(existing)
      }
      const { transferLineId } = await verifyInventoryTransferHoldSource(tx, command, 'allocation')
      await assertInventoryHoldEligibility(tx, command)
      const created = await tx.stockAllocation.create({ data: {
        tenantId, legalEntityId: command.legalEntityId, branchId: command.branchId,
        warehouseId: command.warehouseId, storageLocationId: command.storageLocationId ?? null,
        storageBinId: command.storageBinId ?? null, productId: command.productId,
        productVariantId: command.productVariantId, unitId: command.unitId,
        lotId: command.lotId ?? null, serialNumberId: null,
        stockTransferLineId: transferLineId, allocationKey: command.allocationKey,
        allocationType: 'TRANSFER', sourceType: 'STOCK_TRANSFER_LINE',
        strategy: command.strategy, status: 'RESERVED',
        sourceDocumentId: command.sourceDocumentId,
        sourceLineKey: command.sourceLineKey, sourceEventId: command.sourceEventId,
        quantityScaled: BigInt(command.quantityScaled), quantityScale: command.quantityScale,
        baseQuantityScaled: BigInt(command.baseQuantityScaled),
        baseQuantityScale: command.baseQuantityScale,
        conversionNumerator: BigInt(command.conversionNumerator),
        conversionDenominator: BigInt(command.conversionDenominator),
        reservedAt: new Date(), isSystemGenerated: true,
        createdById: actor.userId, originDeviceId: actor.deviceId
      }, select: allocationSelect })
      await refreshInventoryProjectedHolds(tx, command)
      await appendInventoryHoldAudit(tx, actor, {
        resourceType: 'STOCK_ALLOCATION', actionCode: 'HOLD_CREATE',
        legalEntityId: command.legalEntityId, branchId: command.branchId,
        warehouseId: command.warehouseId, before: null, after: created,
        changedFields: ['status', 'quantityScaled']
      })
      return allocationToRecord(created)
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  } catch (error: unknown) {
    if (error instanceof Prisma.PrismaClientKnownRequestError &&
      ['P2002', 'P2034'].includes(error.code)) throw new RpcFault('CONFLICT')
    throw error
  }
}

export async function releaseInventoryTransferAllocation(
  context: RpcContext, allocationId: string, expectedVersion: number
): Promise<StockAllocationRecord> {
  const tenantId = await inventoryReadTenant(context)
  const db = await connectDatabase()
  return db.$transaction(async (tx) => {
    const row = await tx.stockAllocation.findFirst({ where: { tenantId, id: allocationId } })
    if (!row || row.sourceType !== 'STOCK_TRANSFER_LINE') throw new RpcFault('INVALID_REQUEST')
    const actor = await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.RESERVATIONS_MANAGE,
      row.legalEntityId, row.branchId)
    await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.TRANSFERS_MANAGE,
      row.legalEntityId, row.branchId)
    if (actor.tenantId !== tenantId || row.version !== expectedVersion ||
      !['RESERVED', 'COMMITTED', 'PARTIALLY_FULFILLED'].includes(row.status)) {
      throw new RpcFault('CONFLICT')
    }
    const remaining = row.quantityScaled - row.fulfilledQuantityScaled - row.releasedQuantityScaled
    const baseRemaining = row.baseQuantityScaled - row.baseFulfilledQuantityScaled - row.baseReleasedQuantityScaled
    if (remaining < 0n || baseRemaining < 0n) throw new RpcFault('CONFLICT')
    const result = await tx.stockAllocation.updateMany({
      where: { tenantId, id: row.id, version: row.version, status: row.status },
      data: { releasedQuantityScaled: { increment: remaining },
        baseReleasedQuantityScaled: { increment:
          baseRemaining },
        status: 'RELEASED', releasedAt: new Date(), updatedById: actor.userId,
        version: { increment: 1 } }
    })
    if (result.count !== 1) throw new RpcFault('CONFLICT')
    await refreshInventoryProjectedHolds(tx, row)
    const updated = await tx.stockAllocation.findFirst({ where: { tenantId, id: row.id }, select: allocationSelect })
    if (!updated) throw new RpcFault('CONFLICT')
    await appendInventoryHoldAudit(tx, actor, {
      resourceType: 'STOCK_ALLOCATION', actionCode: 'HOLD_RELEASE',
      legalEntityId: row.legalEntityId, branchId: row.branchId,
      warehouseId: row.warehouseId, before: row, after: updated,
      changedFields: ['status', 'releasedQuantityScaled', 'baseReleasedQuantityScaled']
    })
    return allocationToRecord(updated)
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
}

/** Completes a transfer allocation with a verified outbound movement in same DB tx. */
export async function consumeTransferAllocationInTransaction(
  tx: Prisma.TransactionClient, actor: AuthorizedInventoryActor, movement: {
    tenantId: string; legalEntityId: string; branchId: string; warehouseId: string;
    sourceDocumentId: string; sourceEventId: string; sourceLineKey: string; movementType: string;
    productId: string; productVariantId: string; unitId: string;
    storageLocationId: string | null; storageBinId: string | null;
    lotId: string | null; serialNumberId: string | null;
    quantityDeltaScaled: bigint; quantityScale: number;
    baseQuantityDeltaScaled: bigint; baseQuantityScale: number
  }
): Promise<void> {
  if (movement.movementType !== 'TRANSFER_ISSUE' || movement.quantityDeltaScaled >= 0n ||
    movement.baseQuantityDeltaScaled >= 0n) throw new RpcFault('INVALID_REQUEST')
  const approvedLineKey = await getIssuedTransferHoldLine(tx, movement)
  const row = await tx.stockAllocation.findFirst({ where: {
    tenantId: movement.tenantId, legalEntityId: movement.legalEntityId,
    branchId: movement.branchId, warehouseId: movement.warehouseId,
    sourceType: 'STOCK_TRANSFER_LINE', sourceDocumentId: movement.sourceDocumentId,
    sourceLineKey: approvedLineKey,
    status: { in: ['RESERVED', 'COMMITTED', 'PARTIALLY_FULFILLED'] }
  } })
  if (!row) return
  if (row.quantityScale !== movement.quantityScale ||
    row.baseQuantityScale !== movement.baseQuantityScale ||
    row.storageLocationId !== movement.storageLocationId ||
    row.storageBinId !== movement.storageBinId ||
    row.productId !== movement.productId ||
    row.productVariantId !== movement.productVariantId ||
    row.unitId !== movement.unitId || row.lotId !== movement.lotId ||
    row.serialNumberId !== movement.serialNumberId) throw new RpcFault('CONFLICT')
  const qty = -movement.quantityDeltaScaled
  const baseQty = -movement.baseQuantityDeltaScaled
  const remaining = row.quantityScaled - row.fulfilledQuantityScaled - row.releasedQuantityScaled
  const baseRemaining = row.baseQuantityScaled - row.baseFulfilledQuantityScaled - row.baseReleasedQuantityScaled
  if (qty > remaining || baseQty > baseRemaining || qty <= 0n || baseQty <= 0n) {
    throw new RpcFault('CONFLICT')
  }
  const result = await tx.stockAllocation.updateMany({
    where: { tenantId: row.tenantId, id: row.id, version: row.version, status: row.status },
    data: { fulfilledQuantityScaled: { increment: qty },
      baseFulfilledQuantityScaled: { increment: baseQty },
      status: qty === remaining ? 'FULFILLED' : 'PARTIALLY_FULFILLED',
      fulfilledAt: qty === remaining ? new Date() : null, version: { increment: 1 } }
  })
  if (result.count !== 1) throw new RpcFault('CONFLICT')
  const after = await tx.stockAllocation.findFirst({ where: {
    tenantId: row.tenantId, id: row.id
  }, select: { id: true, version: true, status: true } })
  if (!after || actor.tenantId !== row.tenantId) throw new RpcFault('CONFLICT')
  await appendInventoryHoldAudit(tx, actor, {
    resourceType: 'STOCK_ALLOCATION', actionCode: 'HOLD_FULFILL',
    legalEntityId: row.legalEntityId, branchId: row.branchId,
    warehouseId: row.warehouseId, before: row, after,
    changedFields: ['status', 'fulfilledQuantityScaled', 'baseFulfilledQuantityScaled']
  })
}
