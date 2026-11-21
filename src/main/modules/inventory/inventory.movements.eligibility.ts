import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'
import { checkInventoryPostingEligibility } from './inventory.policies'
import type { InventoryPostingContext } from './inventory.policies'

/** Load every eligibility input under the same tenant and concrete branch. */
export async function assertInventoryPostingEligibility(
  tx: Prisma.TransactionClient, item: StockMovementDraft
): Promise<void> {
  const scope = { tenantId: item.tenantId, legalEntityId: item.legalEntityId,
    branchId: item.branchId, warehouseId: item.warehouseId }
  const tenant = await tx.tenant.findFirst({
    where: { id: item.tenantId, status: 'ACTIVE', archivedAt: null }, select: { id: true }
  })
  const legalEntity = await tx.legalEntity.findFirst({
    where: { tenantId: item.tenantId, id: item.legalEntityId, status: 'ACTIVE', archivedAt: null },
    select: { id: true }
  })
  const branch = await tx.branch.findFirst({
    where: { tenantId: item.tenantId, legalEntityId: item.legalEntityId,
      id: item.branchId, status: 'ACTIVE', archivedAt: null }, select: { id: true }
  })
  if (!tenant || !legalEntity || !branch) throw new RpcFault('INVALID_REQUEST')

  const [warehouse, location, bin, product, variant, unit, lot, serial] = await Promise.all([
    tx.warehouse.findFirst({ where: { ...scope, id: item.warehouseId },
      select: { id: true, tenantId: true, legalEntityId: true, branchId: true,
        status: true, allowReceiving: true, allowShipping: true, allowTransfers: true,
        allowReservations: true, requireLocationTracking: true, requireBinTracking: true,
        isQuarantineWarehouse: true } }),
    item.storageLocationId ? tx.storageLocation.findFirst({
      where: { ...scope, id: item.storageLocationId },
      select: { id: true, tenantId: true, legalEntityId: true, branchId: true,
        warehouseId: true, status: true, allowReceiving: true, allowShipping: true,
        allowPicking: true, allowPutaway: true, allowReservations: true,
        isQuarantineLocation: true }
    }) : Promise.resolve(null),
    item.storageBinId ? tx.storageBin.findFirst({
      where: { ...scope, id: item.storageBinId, storageLocationId: item.storageLocationId ?? undefined },
      select: { id: true, tenantId: true, legalEntityId: true, branchId: true,
        warehouseId: true, storageLocationId: true, status: true, allowPicking: true,
        allowPutaway: true, allowReservations: true, isQuarantineBin: true }
    }) : Promise.resolve(null),
    tx.product.findFirst({ where: { tenantId: item.tenantId, id: item.productId },
      select: { id: true, tenantId: true, kind: true, status: true, trackInventory: true,
        trackLots: true, trackSerialNumbers: true, requiresExpiryDate: true,
        allowFractionalQuantity: true, baseUnitId: true } }),
    tx.productVariant.findFirst({
      where: { tenantId: item.tenantId, productId: item.productId, id: item.productVariantId },
      select: { id: true, tenantId: true, productId: true, status: true }
    }),
    tx.unit.findFirst({ where: { id: item.unitId },
      select: { id: true, tenantId: true, ownerKey: true, status: true } }),
    item.lotId ? tx.stockLot.findFirst({
      where: { tenantId: item.tenantId, productId: item.productId,
        productVariantId: item.productVariantId, id: item.lotId },
      select: { id: true, tenantId: true, productId: true, productVariantId: true,
        warehouseId: true, status: true, qualityStatus: true, expiresOn: true,
        isRecallAffected: true }
    }) : Promise.resolve(null),
    item.serialNumberId ? tx.serialNumber.findFirst({
      where: { tenantId: item.tenantId, productId: item.productId,
        productVariantId: item.productVariantId, id: item.serialNumberId },
      select: { id: true, tenantId: true, productId: true, productVariantId: true,
        lotId: true, status: true, requiresVerification: true, isVerified: true }
    }) : Promise.resolve(null)
  ])
  if (!warehouse || !product || !variant || !unit ||
    (item.storageLocationId && !location) ||
    (item.storageBinId && !bin) || (item.lotId && !lot) ||
    (item.serialNumberId && !serial) || !product.baseUnitId) {
    throw new RpcFault('INVALID_REQUEST')
  }
  // Serial movement/status synchronization is owned by phase D. Never post half-tracked serials.
  if (product.trackSerialNumbers || item.serialNumberId) throw new RpcFault('INVALID_REQUEST')

  const baseUnit = await tx.unit.findFirst({
    where: { id: product.baseUnitId },
    select: { id: true, tenantId: true, ownerKey: true, status: true }
  })
  if (!baseUnit) throw new RpcFault('INVALID_REQUEST')
  const productUnits = await tx.productUnit.findMany({
    where: { tenantId: item.tenantId, productId: product.id, unitId: item.unitId,
      unitOwnerKey: unit.ownerKey, status: 'ACTIVE', isStockUnit: true,
      OR: [{ productVariantId: item.productVariantId }, { productVariantId: null }] },
    select: { tenantId: true, productId: true, productVariantId: true, unitId: true,
      unitOwnerKey: true, status: true, isStockUnit: true,
      allowFractionalQuantity: true, quantityScale: true, quantityStepScaled: true },
    take: 3
  })
  const exactUnits = productUnits.filter((row) => row.productVariantId === item.productVariantId)
  const candidates = exactUnits.length ? exactUnits : productUnits.filter((row) => row.productVariantId === null)
  if (candidates.length !== 1) throw new RpcFault('INVALID_REQUEST')
  const productUnit = candidates[0]
  const now = new Date().toISOString()
  const conversions = unit.id === baseUnit.id ? [] : await tx.unitConversion.findMany({
    where: { tenantId: item.tenantId, productId: product.id, status: 'ACTIVE', isExact: true,
      fromUnitId: unit.id, fromUnitOwnerKey: unit.ownerKey,
      toUnitId: baseUnit.id, toUnitOwnerKey: baseUnit.ownerKey,
      effectiveFrom: { lte: new Date(now) },
      OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: new Date(now) } }] },
    select: { tenantId: true, productId: true, fromUnitId: true, fromUnitOwnerKey: true,
      toUnitId: true, toUnitOwnerKey: true, status: true, isExact: true,
      numerator: true, denominator: true, effectiveFrom: true, effectiveUntil: true },
    take: 2
  })
  if (conversions.length > 1) throw new RpcFault('CONFLICT')
  const conversion = conversions[0] ?? null
  const input: InventoryPostingContext = {
    identity: item,
    operation: item.movementType === 'TRANSFER_ISSUE' ? 'TRANSFER_ISSUE' : 'TRANSFER_RECEIPT',
    now, quantityScaled: item.quantityDeltaScaled, quantityScale: item.quantityScale,
    baseQuantityScaled: item.baseQuantityDeltaScaled, baseQuantityScale: item.baseQuantityScale,
    conversionNumerator: item.conversionNumerator,
    conversionDenominator: item.conversionDenominator,
    warehouse, location, bin, product, variant, unit, baseUnit,
    productUnit: { ...productUnit,
      quantityStepScaled: productUnit.quantityStepScaled?.toString() ?? null },
    conversion: conversion === null ? null : {
      ...conversion, numerator: conversion.numerator.toString(),
      denominator: conversion.denominator.toString(),
      effectiveFrom: conversion.effectiveFrom.toISOString(),
      effectiveUntil: conversion.effectiveUntil?.toISOString() ?? null
    },
    lot: lot === null ? null : { ...lot, expiresOn: lot.expiresOn?.toISOString() ?? null },
    serial
  }
  const outcome = checkInventoryPostingEligibility(input)
  if (!outcome.ok) throw new RpcFault('INVALID_REQUEST')
}
