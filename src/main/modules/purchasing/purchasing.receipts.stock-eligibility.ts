// src/main/modules/purchasing/purchasing.receipts.stock-eligibility.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'
import { checkInventoryPostingEligibility } from '../inventory/inventory.policies'
import type { InventoryPostingContext } from '../inventory/inventory.policies'

export async function assertPurchaseReceiptStockEligibility(
  tx: Prisma.TransactionClient, draft: StockMovementDraft
): Promise<void> {
  if (draft.sourceType !== 'GOODS_RECEIPT' || draft.movementType !== 'PURCHASE_RECEIPT' ||
    draft.lotId != null || draft.serialNumberId != null ||
    BigInt(draft.quantityDeltaScaled) <= 0n ||
    BigInt(draft.baseQuantityDeltaScaled) <= 0n) throw new RpcFault('INVALID_REQUEST')
  const scope = { tenantId: draft.tenantId, legalEntityId: draft.legalEntityId,
    branchId: draft.branchId, warehouseId: draft.warehouseId }
  const [warehouse, location, bin, product, variant, unit] = await Promise.all([
    tx.warehouse.findFirst({ where: { tenantId: draft.tenantId, legalEntityId: draft.legalEntityId,
      branchId: draft.branchId, id: draft.warehouseId, archivedAt: null },
      select: { id: true, tenantId: true, legalEntityId: true, branchId: true,
        status: true, allowReceiving: true, allowPurchaseReceiving: true,
        allowShipping: true, allowTransfers: true, allowReservations: true,
        requireLocationTracking: true, requireBinTracking: true,
        isQuarantineWarehouse: true, isVirtualWarehouse: true } }),
    draft.storageLocationId ? tx.storageLocation.findFirst({ where: {
      ...scope, id: draft.storageLocationId, archivedAt: null
    }, select: { id: true, tenantId: true, legalEntityId: true, branchId: true,
      warehouseId: true, status: true, allowReceiving: true, allowShipping: true,
      allowPicking: true, allowPutaway: true, allowReservations: true,
      isQuarantineLocation: true } }) : Promise.resolve(null),
    draft.storageBinId ? tx.storageBin.findFirst({ where: {
      ...scope, id: draft.storageBinId, archivedAt: null,
      storageLocationId: draft.storageLocationId ?? undefined
    }, select: { id: true, tenantId: true, legalEntityId: true, branchId: true,
      warehouseId: true, storageLocationId: true, status: true,
      allowPicking: true, allowPutaway: true, allowReservations: true,
      isQuarantineBin: true } }) : Promise.resolve(null),
    tx.product.findFirst({ where: { tenantId: draft.tenantId, id: draft.productId, archivedAt: null },
      select: { id: true, tenantId: true, kind: true, status: true,
        trackInventory: true, trackLots: true, trackSerialNumbers: true,
        requiresExpiryDate: true, allowFractionalQuantity: true, baseUnitId: true } }),
    tx.productVariant.findFirst({ where: { tenantId: draft.tenantId,
      productId: draft.productId, id: draft.productVariantId, archivedAt: null },
      select: { id: true, tenantId: true, productId: true, status: true } }),
    tx.unit.findFirst({ where: { id: draft.unitId, archivedAt: null },
      select: { id: true, tenantId: true, ownerKey: true, status: true } })
  ])
  if (!warehouse || !warehouse.allowPurchaseReceiving || warehouse.isVirtualWarehouse ||
    warehouse.isQuarantineWarehouse || !product || !variant || !unit ||
    !product.baseUnitId || product.trackLots || product.trackSerialNumbers ||
    product.requiresExpiryDate || (draft.storageLocationId && !location) ||
    (draft.storageBinId && !bin)) throw new RpcFault('INVALID_REQUEST')
  const baseUnit = await tx.unit.findFirst({ where: { id: product.baseUnitId, archivedAt: null },
    select: { id: true, tenantId: true, ownerKey: true, status: true } })
  if (!baseUnit) throw new RpcFault('INVALID_REQUEST')
  const productUnits = await tx.productUnit.findMany({ where: {
    tenantId: draft.tenantId, productId: product.id, unitId: draft.unitId,
    unitOwnerKey: unit.ownerKey, status: 'ACTIVE', archivedAt: null, isStockUnit: true,
    OR: [{ productVariantId: draft.productVariantId }, { productVariantId: null }]
  }, select: { tenantId: true, productId: true, productVariantId: true,
    unitId: true, unitOwnerKey: true, status: true, isStockUnit: true,
    allowFractionalQuantity: true, quantityScale: true, quantityStepScaled: true }, take: 3 })
  if (productUnits.length > 2) throw new RpcFault('CONFLICT')
  const exact = productUnits.filter((candidate) => candidate.productVariantId === draft.productVariantId)
  const candidates = exact.length ? exact : productUnits.filter((candidate) => candidate.productVariantId === null)
  if (candidates.length !== 1) throw new RpcFault('INVALID_REQUEST')
  const productUnit = candidates[0]
  const at = new Date()
  const conversions = unit.id === baseUnit.id ? [] : await tx.unitConversion.findMany({
    where: { tenantId: draft.tenantId, productId: product.id,
      fromUnitId: unit.id, fromUnitOwnerKey: unit.ownerKey,
      toUnitId: baseUnit.id, toUnitOwnerKey: baseUnit.ownerKey,
      isExact: true, status: 'ACTIVE', archivedAt: null, effectiveFrom: { lte: at },
      OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: at } }] },
    select: { tenantId: true, productId: true, fromUnitId: true,
      fromUnitOwnerKey: true, toUnitId: true, toUnitOwnerKey: true,
      status: true, isExact: true, numerator: true, denominator: true,
      effectiveFrom: true, effectiveUntil: true }, take: 2
  })
  if (conversions.length > 1) throw new RpcFault('CONFLICT')
  const conversion = conversions[0] ?? null
  const input: InventoryPostingContext = {
    identity: draft, operation: 'RECEIPT', now: at.toISOString(),
    quantityScaled: draft.quantityDeltaScaled, quantityScale: draft.quantityScale,
    baseQuantityScaled: draft.baseQuantityDeltaScaled,
    baseQuantityScale: draft.baseQuantityScale,
    conversionNumerator: draft.conversionNumerator,
    conversionDenominator: draft.conversionDenominator,
    warehouse, location, bin, product, variant, unit, baseUnit,
    productUnit: { ...productUnit,
      quantityStepScaled: productUnit.quantityStepScaled?.toString() ?? null },
    conversion: conversion === null ? null : {
      ...conversion, numerator: conversion.numerator.toString(),
      denominator: conversion.denominator.toString(),
      effectiveFrom: conversion.effectiveFrom.toISOString(),
      effectiveUntil: conversion.effectiveUntil?.toISOString() ?? null
    },
    lot: null, serial: null
  }
  const eligibility = checkInventoryPostingEligibility(input)
  if (!eligibility.ok) throw new RpcFault('INVALID_REQUEST')
}
