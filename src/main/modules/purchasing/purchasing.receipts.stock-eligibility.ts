// src/main/modules/purchasing/purchasing.receipts.stock-eligibility.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'
import { checkInventoryPostingEligibility } from '../inventory/inventory.policies'
import type { InventoryPostingContext } from '../inventory/inventory.policies'

type Tx = Prisma.TransactionClient

function ids(values: readonly (string | null | undefined)[]): string[] {
  return [...new Set(values.filter((value): value is string => typeof value === 'string'))]
}
function key(...values: string[]): string { return JSON.stringify(values) }

export async function assertPurchaseReceiptStockEligibilityBatch(
  tx: Tx, drafts: readonly StockMovementDraft[], at: Date
): Promise<void> {
  if (drafts.length < 1 || drafts.length > 100) throw new RpcFault('INVALID_REQUEST')
  const first = drafts[0]
  const scope = { tenantId: first.tenantId, legalEntityId: first.legalEntityId,
    branchId: first.branchId, warehouseId: first.warehouseId }
  if (drafts.some(draft => draft.tenantId !== scope.tenantId || draft.legalEntityId !== scope.legalEntityId ||
    draft.branchId !== scope.branchId || draft.warehouseId !== scope.warehouseId ||
    draft.sourceType !== 'GOODS_RECEIPT' || draft.movementType !== 'PURCHASE_RECEIPT' ||
    draft.lotId != null || draft.serialNumberId != null || BigInt(draft.quantityDeltaScaled) <= 0n ||
    BigInt(draft.baseQuantityDeltaScaled) <= 0n)) throw new RpcFault('INVALID_REQUEST')
  const locationIds = ids(drafts.map(row => row.storageLocationId))
  const binIds = ids(drafts.map(row => row.storageBinId))
  const [warehouse, locations, bins, products, variants] = await Promise.all([
    tx.warehouse.findFirst({ where: { tenantId: scope.tenantId, legalEntityId: scope.legalEntityId,
      branchId: scope.branchId, id: scope.warehouseId, archivedAt: null },
      select: { id: true, tenantId: true, legalEntityId: true, branchId: true,
        status: true, allowReceiving: true, allowPurchaseReceiving: true,
        allowShipping: true, allowTransfers: true, allowReservations: true,
        requireLocationTracking: true, requireBinTracking: true,
        isQuarantineWarehouse: true, isVirtualWarehouse: true } }),
    locationIds.length ? tx.storageLocation.findMany({ where: {
      ...scope, id: { in: locationIds }, archivedAt: null
    }, select: { id: true, tenantId: true, legalEntityId: true, branchId: true,
      warehouseId: true, status: true, allowReceiving: true, allowShipping: true,
      allowPicking: true, allowPutaway: true, allowReservations: true,
      isQuarantineLocation: true } }) : [],
    binIds.length ? tx.storageBin.findMany({ where: { ...scope, id: { in: binIds }, archivedAt: null },
      select: { id: true, tenantId: true, legalEntityId: true, branchId: true,
        warehouseId: true, storageLocationId: true, status: true, allowPicking: true,
        allowPutaway: true, allowReservations: true, isQuarantineBin: true } }) : [],
    tx.product.findMany({ where: { tenantId: scope.tenantId,
      id: { in: ids(drafts.map(row => row.productId)) }, archivedAt: null },
      select: { id: true, tenantId: true, kind: true, status: true, trackInventory: true,
        trackLots: true, trackSerialNumbers: true, requiresExpiryDate: true,
        allowFractionalQuantity: true, baseUnitId: true } }),
    tx.productVariant.findMany({ where: { tenantId: scope.tenantId,
      id: { in: ids(drafts.map(row => row.productVariantId)) }, archivedAt: null },
      select: { id: true, tenantId: true, productId: true, status: true } })
  ])
  if (!warehouse || !warehouse.allowPurchaseReceiving || warehouse.isVirtualWarehouse ||
    warehouse.isQuarantineWarehouse) throw new RpcFault('INVALID_REQUEST')
  const units = await tx.unit.findMany({ where: { id: { in: ids([
    ...drafts.map(row => row.unitId), ...products.map(row => row.baseUnitId)]) }, archivedAt: null,
    OR: [{ tenantId: scope.tenantId }, { tenantId: null }] },
    select: { id: true, tenantId: true, ownerKey: true, status: true } })
  const byId = <T extends { id: string }>(rows: readonly T[]) => new Map(rows.map(row => [row.id, row]))
  const productMap = byId(products), unitMap = byId(units), locationMap = byId(locations), binMap = byId(bins)
  const variantMap = new Map(variants.map(row => [key(row.productId, row.id), row]))
  const prepared = drafts.map(draft => {
    const product = productMap.get(draft.productId)
    const variant = variantMap.get(key(draft.productId, draft.productVariantId))
    const unit = unitMap.get(draft.unitId)
    const baseUnit = product?.baseUnitId ? unitMap.get(product.baseUnitId) : undefined
    const location = draft.storageLocationId ? locationMap.get(draft.storageLocationId) ?? null : null
    const bin = draft.storageBinId ? binMap.get(draft.storageBinId) ?? null : null
    if (!product || !variant || !unit || !baseUnit || product.trackLots || product.trackSerialNumbers ||
      product.requiresExpiryDate || (draft.storageLocationId && !location) ||
      (draft.storageBinId && (!bin || bin.storageLocationId !== draft.storageLocationId)))
      throw new RpcFault('INVALID_REQUEST')
    return { draft, product, variant, unit, baseUnit, location, bin }
  })
  const assignmentSelect = { id: true, tenantId: true, productId: true, productVariantId: true,
    unitId: true, unitOwnerKey: true, status: true, isStockUnit: true,
    allowFractionalQuantity: true, quantityScale: true, quantityStepScaled: true } as const
  const conversionSelect = { tenantId: true, productId: true, fromUnitId: true, fromUnitOwnerKey: true,
    toUnitId: true, toUnitOwnerKey: true, status: true, isExact: true, numerator: true, denominator: true,
    effectiveFrom: true, effectiveUntil: true } as const
  type Assignment = Prisma.ProductUnitGetPayload<{ select: typeof assignmentSelect }>
  type Conversion = Prisma.UnitConversionGetPayload<{ select: typeof conversionSelect }>
  const assignments = new Map<string, Assignment>()
  const conversions = new Map<string, Conversion[]>()
  const assignmentFilters = new Map<string, Prisma.ProductUnitWhereInput>()
  const conversionFilters = new Map<string, Prisma.UnitConversionWhereInput>()
  for (const { product, variant, unit, baseUnit } of prepared) {
    assignmentFilters.set(key(product.id, variant.id, unit.id, unit.ownerKey), {
      productId: product.id, unitId: unit.id, unitOwnerKey: unit.ownerKey,
      OR: [{ productVariantId: variant.id }, { productVariantId: null }]
    })
    if (unit.id !== baseUnit.id) conversionFilters.set(key(product.id, unit.id, unit.ownerKey, baseUnit.id, baseUnit.ownerKey), {
      productId: product.id, fromUnitId: unit.id, fromUnitOwnerKey: unit.ownerKey,
      toUnitId: baseUnit.id, toUnitOwnerKey: baseUnit.ownerKey
    })
  }
  const assignmentQueries = [...assignmentFilters.values()]
  for (let i = 0; i < assignmentQueries.length; i += 25) {
    const filters = assignmentQueries.slice(i, i + 25)
    const rows = await tx.productUnit.findMany({ where: { tenantId: scope.tenantId, status: 'ACTIVE',
      archivedAt: null, isStockUnit: true, OR: filters }, select: assignmentSelect, take: filters.length * 2 + 1 })
    if (rows.length > filters.length * 2) throw new RpcFault('CONFLICT')
    for (const row of rows) assignments.set(row.id, row)
  }
  const conversionQueries = [...conversionFilters.values()]
  for (let i = 0; i < conversionQueries.length; i += 25) {
    const filters = conversionQueries.slice(i, i + 25)
    const rows = await tx.unitConversion.findMany({ where: { tenantId: scope.tenantId, status: 'ACTIVE',
      archivedAt: null, isExact: true, effectiveFrom: { lte: at }, AND: [
        { OR: filters }, { OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: at } }] }
      ] }, select: conversionSelect, take: filters.length + 1 })
    if (rows.length > filters.length) throw new RpcFault('CONFLICT')
    for (const row of rows) {
      const k = key(row.productId, row.fromUnitId, row.fromUnitOwnerKey, row.toUnitId, row.toUnitOwnerKey)
      const group = conversions.get(k) ?? []
      group.push(row)
      conversions.set(k, group)
    }
  }
  const byAssignment = new Map<string, Assignment[]>()
  for (const row of assignments.values()) {
    const k = key(row.productId, row.unitId, row.unitOwnerKey)
    const group = byAssignment.get(k) ?? []
    group.push(row)
    byAssignment.set(k, group)
  }
  for (const { draft, product, variant, unit, baseUnit, location, bin } of prepared) {
    const productUnits = (byAssignment.get(key(product.id, unit.id, unit.ownerKey)) ?? [])
      .filter(row => row.productVariantId === draft.productVariantId || row.productVariantId === null)
    if (productUnits.length > 2) throw new RpcFault('CONFLICT')
    const exact = productUnits.filter(row => row.productVariantId === draft.productVariantId)
    const candidates = exact.length ? exact : productUnits.filter(row => row.productVariantId === null)
    if (candidates.length !== 1) throw new RpcFault('INVALID_REQUEST')
    const productUnit = candidates[0]
    const rows = conversions.get(key(product.id, unit.id, unit.ownerKey, baseUnit.id, baseUnit.ownerKey)) ?? []
    if (rows.length > 1) throw new RpcFault('CONFLICT')
    const conversion = rows[0] ?? null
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
}

export async function assertPurchaseReceiptStockEligibility(tx: Tx, draft: StockMovementDraft): Promise<void> {
  return assertPurchaseReceiptStockEligibilityBatch(tx, [draft], new Date())
}
