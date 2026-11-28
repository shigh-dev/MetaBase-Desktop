// src/main/modules/inventory/inventory.transfers.workflow.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { convertInventoryQuantityExact } from '../../../shared/contracts/inventory-validation'
import type { InventoryTransferCreateRequest, InventoryTransferAddLineRequest } from '../../../shared/contracts/inventory-transfers'
import type { AuthorizedInventoryActor } from './inventory.permission-definitions'
import { transferSelect, transferLineSelect, transferToRecord, transferLineToRecord } from './inventory.transfers.data'
import { appendInventoryTransferAudit } from './inventory.transfers.audit'
import { nextInventoryTransferCode, MAX_TRANSFER_CODE_ROWS } from '../../../shared/contracts/inventory-transfers'
import { applyApprovedStockTransfer, assertLocalTransferOwner } from './inventory.transfers.approval'

export async function findActiveTransferWarehouses(
  tx: Prisma.TransactionClient, tenantId: string, legalEntityId: string,
  fromBranchId: string, fromWarehouseId: string,
  toBranchId: string, toWarehouseId: string
): Promise<void> {
  const settings = await tx.legalEntitySettings.findFirst({ where: { tenantId, legalEntityId },
    select: { allowCrossBranchTransfers: true } })
  if (!settings || (fromBranchId !== toBranchId && !settings.allowCrossBranchTransfers)) throw new RpcFault('ACCESS_DENIED')
  const [tenant, entity, sourceBranch, targetBranch, source, target] = await Promise.all([
    tx.tenant.findFirst({ where: { id: tenantId, status: 'ACTIVE', archivedAt: null }, select: { id: true } }),
    tx.legalEntity.findFirst({ where: { tenantId, id: legalEntityId, status: 'ACTIVE', archivedAt: null }, select: { id: true } }),
    tx.branch.findFirst({ where: { tenantId, legalEntityId, id: fromBranchId, status: 'ACTIVE', archivedAt: null }, select: { id: true } }),
    tx.branch.findFirst({ where: { tenantId, legalEntityId, id: toBranchId, status: 'ACTIVE', archivedAt: null }, select: { id: true } }),
    tx.warehouse.findFirst({ where: { tenantId, legalEntityId, branchId: fromBranchId,
      id: fromWarehouseId, status: 'ACTIVE', archivedAt: null, isVirtualWarehouse: false, isQuarantineWarehouse: false, allowTransfers: true, allowShipping: true }, select: { id: true } }),
    tx.warehouse.findFirst({ where: { tenantId, legalEntityId, branchId: toBranchId,
      id: toWarehouseId, status: 'ACTIVE', archivedAt: null, isVirtualWarehouse: false, isQuarantineWarehouse: false, allowTransfers: true, allowReceiving: true }, select: { id: true } })
  ])
  if (!tenant || !entity || !sourceBranch || !targetBranch || !source || !target ||
    fromBranchId === toBranchId && fromWarehouseId === toWarehouseId) {
    throw new RpcFault('INVALID_REQUEST')
  }
}

async function getTransfer(tx: Prisma.TransactionClient, tenantId: string,
  transferId: string) {
  const row = await tx.stockTransfer.findFirst({ where: { tenantId, id: transferId } })
  if (!row) throw new RpcFault('INVALID_REQUEST')
  return row
}

export async function allocateTransferCode(tx: Prisma.TransactionClient, tenantId: string,
  legalEntityId: string, fromBranchId: string): Promise<string> {
  const rows = await tx.stockTransfer.findMany({ where: { tenantId, legalEntityId, fromBranchId,
    transferCode: { startsWith: 'TRF-' } }, select: { transferCode: true }, take: MAX_TRANSFER_CODE_ROWS + 1 })
  const code = nextInventoryTransferCode(rows.map(row => row.transferCode))
  if (code === null) throw new RpcFault('CONFLICT')
  return code
}

export async function createInventoryTransfer(
  tx: Prisma.TransactionClient, actor: AuthorizedInventoryActor,
  input: InventoryTransferCreateRequest, localFingerprint?: string
) {
  const previous = await tx.stockTransfer.findFirst({ where: {
    tenantId: actor.tenantId, fromBranchId: input.fromBranchId,
    idempotencyKey: input.idempotencyKey }, select: transferSelect })
  if (previous) {
    if (previous.legalEntityId !== input.legalEntityId ||
      previous.fromWarehouseId !== input.fromWarehouseId ||
      previous.toBranchId !== input.toBranchId ||
      previous.toWarehouseId !== input.toWarehouseId ||
      previous.requiresApproval !== (localFingerprint === undefined) ||
      previous.description !== (input.description ?? null)) throw new RpcFault('CONFLICT')
    if (localFingerprint !== undefined) throw new RpcFault('CONFLICT')
    return transferToRecord(previous)
  }
  await findActiveTransferWarehouses(tx, actor.tenantId, input.legalEntityId,
    input.fromBranchId, input.fromWarehouseId, input.toBranchId, input.toWarehouseId)
  if (localFingerprint !== undefined) await assertLocalTransferOwner(tx, actor, input)
  const transferCode = await allocateTransferCode(tx, actor.tenantId, input.legalEntityId, input.fromBranchId)
  const created = await tx.stockTransfer.create({ data: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    fromBranchId: input.fromBranchId, fromWarehouseId: input.fromWarehouseId,
    toBranchId: input.toBranchId, toWarehouseId: input.toWarehouseId,
    transferCode, idempotencyKey: input.idempotencyKey,
    type: input.fromBranchId === input.toBranchId ? 'WAREHOUSE' : 'INTER_BRANCH',
    status: 'DRAFT', requiresApproval: localFingerprint === undefined,
    ...(localFingerprint === undefined ? {} : { correlationId: localFingerprint }),
    description: input.description ?? null,
    requestedById: actor.userId, createdById: actor.userId,
    originDeviceId: actor.deviceId
  }, select: transferSelect })
  await appendInventoryTransferAudit(tx, actor, {
    legalEntityId: input.legalEntityId, branchId: input.fromBranchId,
    actionCode: 'TRANSFER_CREATE', resourceType: 'STOCK_TRANSFER',
    before: null, after: created, fields: ['status', 'transferCode', 'type']
  })
  return transferToRecord(created)
}

export async function addInventoryTransferLine(
  tx: Prisma.TransactionClient, actor: AuthorizedInventoryActor,
  input: InventoryTransferAddLineRequest
) {
  const transfer = await getTransfer(tx, actor.tenantId, input.transferId)
  if (transfer.status !== 'DRAFT' || transfer.version !== input.expectedVersion ||
    transfer.expectedLineCount >= 500) throw new RpcFault('CONFLICT')
  await findActiveTransferWarehouses(tx, actor.tenantId, transfer.legalEntityId,
    transfer.fromBranchId, transfer.fromWarehouseId,
    transfer.toBranchId, transfer.toWarehouseId)
  const [product, variant, unit, productUnits] = await Promise.all([
    tx.product.findFirst({ where: { tenantId: actor.tenantId,
      id: input.productId, status: 'ACTIVE', archivedAt: null, trackInventory: true },
      select: { id: true, name: true, code: true, baseUnitId: true, allowFractionalQuantity: true, trackLots: true,
        trackSerialNumbers: true, requiresExpiryDate: true, kind: true } }),
    tx.productVariant.findFirst({ where: { tenantId: actor.tenantId,
      productId: input.productId, id: input.productVariantId, status: 'ACTIVE', archivedAt: null },
      select: { id: true } }),
    tx.unit.findFirst({ where: { id: input.unitId, status: 'ACTIVE', archivedAt: null },
      select: { id: true, ownerKey: true, tenantId: true, code: true, name: true } }),
    tx.productUnit.findMany({ where: { tenantId: actor.tenantId,
      productId: input.productId, unitId: input.unitId, status: 'ACTIVE', archivedAt: null,
      isStockUnit: true, OR: [{ productVariantId: input.productVariantId },
        { productVariantId: null }] }, select: { id: true, productVariantId: true, unitOwnerKey: true,
        quantityScale: true, allowFractionalQuantity: true, quantityStepScaled: true }, take: 3 })
  ])
  const exactProductUnits = productUnits.filter((item) => item.productVariantId === input.productVariantId)
  const selectedUnits = exactProductUnits.length ? exactProductUnits :
    productUnits.filter((item) => item.productVariantId === null)
  const productUnit = selectedUnits.length === 1 ? selectedUnits[0] : null
  if (!product || product.kind !== 'STOCK_ITEM' || !variant || !unit || !productUnit || productUnits.length > 2 ||
    productUnit.unitOwnerKey !== unit.ownerKey ||
    unit.tenantId !== null && unit.tenantId !== actor.tenantId ||
    input.quantityScale !== productUnit.quantityScale ||
    !product.baseUnitId ||
    !productUnit.allowFractionalQuantity &&
      BigInt(input.quantityScaled) % (10n ** BigInt(input.quantityScale)) !== 0n ||
    productUnit.quantityStepScaled &&
      BigInt(input.quantityScaled) % productUnit.quantityStepScaled !== 0n ||
    product.trackSerialNumbers || product.requiresExpiryDate && !input.sourceLotId ||
    product.trackLots && !input.sourceLotId ||
    !product.trackLots && input.sourceLotId) throw new RpcFault('INVALID_REQUEST')
  if (product.trackSerialNumbers) throw new RpcFault('INVALID_REQUEST')
  let numerator = 1n
  let denominator = 1n
  const baseUnit = await tx.unit.findFirst({ where: { id: product.baseUnitId,
    status: 'ACTIVE', archivedAt: null, OR: [{ tenantId: null }, { tenantId: actor.tenantId }] }, select: { id: true, ownerKey: true, quantityScale: true } })
  if (!baseUnit) throw new RpcFault('INVALID_REQUEST')
  if (unit.id !== baseUnit.id) {
    const conversions = await tx.unitConversion.findMany({ where: {
      tenantId: actor.tenantId, productId: input.productId,
      fromUnitId: unit.id, fromUnitOwnerKey: unit.ownerKey,
      toUnitId: baseUnit.id, toUnitOwnerKey: baseUnit.ownerKey,
      status: 'ACTIVE', isExact: true,
      effectiveFrom: { lte: new Date() }, OR: [
        { effectiveUntil: null }, { effectiveUntil: { gt: new Date() } }]
    }, select: { numerator: true, denominator: true }, take: 2 })
    if (conversions.length !== 1) throw new RpcFault('CONFLICT')
    numerator = conversions[0].numerator
    denominator = conversions[0].denominator
  }
  if (numerator <= 0n || denominator <= 0n) throw new RpcFault('INVALID_REQUEST')
  const baseScale = unit.id === baseUnit.id ? productUnit.quantityScale : baseUnit.quantityScale
  const baseQuantity = convertInventoryQuantityExact({
    quantityScaled: input.quantityScaled, quantityScale: input.quantityScale,
    baseQuantityScale: baseScale, numerator: numerator.toString(),
    denominator: denominator.toString()
  })
  if (baseQuantity === null || BigInt(baseQuantity) <= 0n ||
    !product.allowFractionalQuantity &&
      BigInt(baseQuantity) % (10n ** BigInt(baseScale)) !== 0n) {
    throw new RpcFault('INVALID_REQUEST')
  }
  if (input.sourceLotId) {
    const lot = await tx.stockLot.findFirst({ where: { tenantId: actor.tenantId,
      productId: input.productId, productVariantId: input.productVariantId,
      id: input.sourceLotId, status: 'ACTIVE', qualityStatus: 'RELEASED',
      warehouseId: null,
      isRecallAffected: false, OR: [{ expiresOn: null },
        { expiresOn: { gt: new Date() } }] }, select: { id: true } })
    if (!lot) throw new RpcFault('INVALID_REQUEST')
  }
  const line = await tx.stockTransferLine.create({ data: {
    tenantId: actor.tenantId, legalEntityId: transfer.legalEntityId,
    stockTransferId: transfer.id,
    lineKey: input.lineKey, lineNumber: transfer.expectedLineCount + 1,
    productId: input.productId, productVariantId: input.productVariantId,
    unitId: input.unitId, unitOwnerKey: unit.ownerKey,
    productNameSnapshot: product.name, productCodeSnapshot: product.code,
    unitCodeSnapshot: unit.code, unitNameSnapshot: unit.name,
    status: 'DRAFT', requestedQuantityScaled: BigInt(input.quantityScaled),
    quantityScale: input.quantityScale, requestedBaseQuantityScaled: BigInt(baseQuantity),
    baseQuantityScale: baseScale, conversionNumerator: numerator,
    conversionDenominator: denominator, sourceLotId: input.sourceLotId ?? null,
    requiresLotTracking: product.trackLots,
    requiresSerialTracking: false, requiresExpiryCheck: product.requiresExpiryDate,
    createdById: actor.userId, originDeviceId: actor.deviceId
  }, select: transferLineSelect })
  const bump = await tx.stockTransfer.updateMany({ where: {
    tenantId: actor.tenantId, id: transfer.id, status: 'DRAFT', version: transfer.version
  }, data: { expectedLineCount: { increment: 1 },
    version: { increment: 1 }, updatedById: actor.userId } })
  if (bump.count !== 1) throw new RpcFault('CONFLICT')
  await appendInventoryTransferAudit(tx, actor, {
    legalEntityId: transfer.legalEntityId, branchId: transfer.fromBranchId,
    actionCode: 'TRANSFER_LINE_CREATE', resourceType: 'STOCK_TRANSFER_LINE',
    before: null, after: line, fields: ['status', 'requestedQuantityScaled']
  })
  await appendInventoryTransferAudit(tx, actor, {
    legalEntityId: transfer.legalEntityId, branchId: transfer.fromBranchId,
    actionCode: 'TRANSFER_UPDATE', resourceType: 'STOCK_TRANSFER',
    before: transfer, after: { id: transfer.id, status: transfer.status,
      version: transfer.version + 1 }, fields: ['expectedLineCount']
  })
  return transferLineToRecord(line)
}

export async function submitInventoryTransfer(
  tx: Prisma.TransactionClient, actor: AuthorizedInventoryActor,
  transferId: string, expectedVersion: number
) {
  const transfer = await getTransfer(tx, actor.tenantId, transferId)
  if (transfer.status !== 'DRAFT' || transfer.version !== expectedVersion ||
    transfer.expectedLineCount < 1 ||
    transfer.expectedLineCount > 500 ||
    await tx.stockTransferLine.count({ where: {
      tenantId: actor.tenantId, stockTransferId: transfer.id, status: 'DRAFT'
    } }) !== transfer.expectedLineCount) throw new RpcFault('CONFLICT')
  await findActiveTransferWarehouses(tx, actor.tenantId, transfer.legalEntityId,
    transfer.fromBranchId, transfer.fromWarehouseId,
    transfer.toBranchId, transfer.toWarehouseId)
  const bumped = await tx.stockTransfer.updateMany({ where: { tenantId: actor.tenantId,
    id: transfer.id, version: transfer.version, status: 'DRAFT' },
    data: { status: 'PENDING_APPROVAL', version: { increment: 1 } } })
  if (bumped.count !== 1) throw new RpcFault('CONFLICT')
  await appendInventoryTransferAudit(tx, actor, { legalEntityId: transfer.legalEntityId,
    branchId: transfer.fromBranchId, actionCode: 'TRANSFER_SUBMIT',
    resourceType: 'STOCK_TRANSFER', before: transfer,
    after: { id: transfer.id, version: transfer.version + 1, status: 'PENDING_APPROVAL' },
    fields: ['status'] })
  const after = await tx.stockTransfer.findFirst({ where: { tenantId: actor.tenantId,
    id: transfer.id }, select: transferSelect })
  if (!after) throw new RpcFault('CONFLICT')
  return transferToRecord(after)
}

export async function approveInventoryTransfer(
  tx: Prisma.TransactionClient, actor: AuthorizedInventoryActor,
  transferId: string, expectedVersion: number, localOwner = false
) {
  const transfer = await getTransfer(tx, actor.tenantId, transferId)
  if (transfer.status !== 'PENDING_APPROVAL' || transfer.version !== expectedVersion ||
    transfer.expectedLineCount < 1 ||
    await tx.stockTransferLine.count({ where: { tenantId: actor.tenantId,
      stockTransferId: transfer.id, status: 'DRAFT' } }) !== transfer.expectedLineCount) {
    throw new RpcFault('CONFLICT')
  }
  await findActiveTransferWarehouses(tx, actor.tenantId, transfer.legalEntityId,
    transfer.fromBranchId, transfer.fromWarehouseId,
    transfer.toBranchId, transfer.toWarehouseId)
  if (localOwner === transfer.requiresApproval) throw new RpcFault('ACCESS_DENIED')
  if (localOwner) await assertLocalTransferOwner(tx, actor, transfer)
  const reference = localOwner ? `LOCAL_OWNER:${transfer.id}` : await applyApprovedStockTransfer(tx, actor, transfer)
  const lines = await tx.stockTransferLine.findMany({ where: { tenantId: actor.tenantId,
    stockTransferId: transfer.id, status: 'DRAFT' }, select: { id: true, version: true,
      status: true, requestedQuantityScaled: true, requestedBaseQuantityScaled: true } })
  if (lines.length !== transfer.expectedLineCount) throw new RpcFault('CONFLICT')
  for (const line of lines) {
    const update = await tx.stockTransferLine.updateMany({ where: {
      tenantId: actor.tenantId, id: line.id, status: 'DRAFT', version: line.version
    }, data: { status: 'APPROVED', approvedAt: new Date(),
      approvedQuantityScaled: line.requestedQuantityScaled,
      approvedBaseQuantityScaled: line.requestedBaseQuantityScaled,
      version: { increment: 1 } } })
    if (update.count !== 1) throw new RpcFault('CONFLICT')
    await appendInventoryTransferAudit(tx, actor, { legalEntityId: transfer.legalEntityId,
      branchId: transfer.fromBranchId, resourceType: 'STOCK_TRANSFER_LINE',
      actionCode: 'TRANSFER_LINE_APPROVE', before: line,
      after: { id: line.id, status: 'APPROVED', version: line.version + 1 },
      fields: ['status', 'approvedQuantityScaled'] })
  }
  const bump = await tx.stockTransfer.updateMany({ where: { tenantId: actor.tenantId,
    id: transfer.id, version: transfer.version, status: 'PENDING_APPROVAL' }, data: {
    status: 'APPROVED', approvalReference: reference,
    approvedById: actor.userId, approvedAt: new Date(),
    approvedLineCount: lines.length, version: { increment: 1 } } })
  if (bump.count !== 1) throw new RpcFault('CONFLICT')
  await appendInventoryTransferAudit(tx, actor, { legalEntityId: transfer.legalEntityId,
    branchId: transfer.fromBranchId, resourceType: 'STOCK_TRANSFER',
    actionCode: localOwner ? 'TRANSFER_LOCAL_OWNER_CONFIRM' : 'TRANSFER_APPROVE', before: transfer,
    after: { id: transfer.id, status: 'APPROVED', version: transfer.version + 1 },
    fields: ['status', 'approvalReference', 'approvedLineCount'] })
  const after = await tx.stockTransfer.findFirst({ where: { tenantId: actor.tenantId,
    id: transfer.id }, select: transferSelect })
  if (!after) throw new RpcFault('CONFLICT')
  return transferToRecord(after)
}
