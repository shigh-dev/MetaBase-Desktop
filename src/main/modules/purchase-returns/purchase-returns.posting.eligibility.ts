// src/main/modules/purchase-returns/purchase-returns.posting.eligibility.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { checkInventoryPostingEligibility } from '../inventory/inventory.policies'
import type { InventoryPostingContext } from '../inventory/inventory.policies'
import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'

export async function assertPurchaseReturnStockIssueEligibility(
  tx: Prisma.TransactionClient, draft: StockMovementDraft
): Promise<void> {
  if (draft.sourceType !== 'PURCHASE_RETURN' ||
    draft.movementType !== 'PURCHASE_RETURN_ISSUE' ||
    draft.lotId !== null || draft.serialNumberId !== null ||
    draft.storageLocationId !== null || draft.storageBinId !== null ||
    BigInt(draft.quantityDeltaScaled) >= 0n ||
    BigInt(draft.baseQuantityDeltaScaled) >= 0n) throw new RpcFault('INVALID_REQUEST')
  const scope = { tenantId: draft.tenantId, legalEntityId: draft.legalEntityId,
    branchId: draft.branchId }
  const [warehouse, product, variant, unit] = await Promise.all([
    tx.warehouse.findFirst({ where: { ...scope, id: draft.warehouseId,
      archivedAt: null, isVirtualWarehouse: false,
      requireLocationTracking: false, requireBinTracking: false },
    select: { id: true, tenantId: true, legalEntityId: true, branchId: true,
      status: true, allowReceiving: true, allowShipping: true,
      allowTransfers: true, allowReservations: true,
      requireLocationTracking: true, requireBinTracking: true,
      isQuarantineWarehouse: true } }),
    tx.product.findFirst({ where: { tenantId: draft.tenantId,
      id: draft.productId }, select: { id: true, tenantId: true,
      kind: true, status: true, trackInventory: true, trackLots: true,
      trackSerialNumbers: true, requiresExpiryDate: true,
      allowFractionalQuantity: true, baseUnitId: true } }),
    tx.productVariant.findFirst({ where: { tenantId: draft.tenantId,
      productId: draft.productId, id: draft.productVariantId }, select: {
      id: true, tenantId: true, productId: true, status: true } }),
    tx.unit.findFirst({ where: { id: draft.unitId }, select: {
      id: true, tenantId: true, ownerKey: true, status: true } })
  ])
  if (!warehouse || !product || !variant || !unit || !product.baseUnitId ||
    product.trackLots || product.trackSerialNumbers || product.requiresExpiryDate) {
    throw new RpcFault('INVALID_REQUEST')
  }
  const baseUnit = product.baseUnitId === unit.id ? unit : await tx.unit.findFirst({ where: { id: product.baseUnitId },
    select: { id: true, tenantId: true, ownerKey: true, status: true } })
  if (!baseUnit) throw new RpcFault('INVALID_REQUEST')
  const units = await tx.productUnit.findMany({ where: {
    tenantId: draft.tenantId, productId: draft.productId, unitId: draft.unitId,
    unitOwnerKey: unit.ownerKey, status: 'ACTIVE', isStockUnit: true,
    OR: [{ productVariantId: draft.productVariantId }, { productVariantId: null }]
  }, select: { tenantId: true, productId: true, productVariantId: true,
    unitId: true, unitOwnerKey: true, status: true, isStockUnit: true,
    allowFractionalQuantity: true, quantityScale: true,
    quantityStepScaled: true }, take: 3 })
  if (units.length >= 3 && units.filter(item => item.productVariantId === draft.productVariantId).length !== 1) throw new RpcFault('INVALID_REQUEST')
  const exact = units.filter((item) => item.productVariantId === draft.productVariantId)
  const candidates = exact.length ? exact : units.filter((item) => item.productVariantId === null)
  if (candidates.length !== 1) throw new RpcFault('INVALID_REQUEST')
  const productUnit = candidates[0]
  const now = new Date()
  const conversions = unit.id === baseUnit.id ? [] : await tx.unitConversion.findMany({
    where: { tenantId: draft.tenantId, productId: draft.productId,
      fromUnitId: unit.id, fromUnitOwnerKey: unit.ownerKey,
      toUnitId: baseUnit.id, toUnitOwnerKey: baseUnit.ownerKey,
      status: 'ACTIVE', isExact: true, effectiveFrom: { lte: now },
      OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: now } }] },
    select: { tenantId: true, productId: true, fromUnitId: true,
      fromUnitOwnerKey: true, toUnitId: true, toUnitOwnerKey: true,
      status: true, isExact: true, numerator: true, denominator: true,
      effectiveFrom: true, effectiveUntil: true }, take: 2
  })
  if (conversions.length > 1) throw new RpcFault('CONFLICT')
  const conversion = conversions[0] ?? null
  const context: InventoryPostingContext = {
    identity: draft, operation: 'ISSUE', now: now.toISOString(),
    quantityScaled: draft.quantityDeltaScaled, quantityScale: draft.quantityScale,
    baseQuantityScaled: draft.baseQuantityDeltaScaled,
    baseQuantityScale: draft.baseQuantityScale,
    conversionNumerator: draft.conversionNumerator,
    conversionDenominator: draft.conversionDenominator,
    warehouse, location: null, bin: null, product, variant, unit, baseUnit,
    productUnit: { ...productUnit,
      quantityStepScaled: productUnit.quantityStepScaled?.toString() ?? null },
    conversion: conversion === null ? null : {
      ...conversion, numerator: conversion.numerator.toString(),
      denominator: conversion.denominator.toString(),
      effectiveFrom: conversion.effectiveFrom.toISOString(),
      effectiveUntil: conversion.effectiveUntil?.toISOString() ?? null
    }, lot: null, serial: null
  }
  if (!checkInventoryPostingEligibility(context).ok) throw new RpcFault('INVALID_REQUEST')
}
