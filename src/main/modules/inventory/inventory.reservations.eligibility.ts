// src/main/modules/inventory/inventory.reservations.eligibility.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { convertInventoryQuantityExact } from '../../../shared/contracts/inventory-validation'
import { deriveStockBalanceKey } from '../../../shared/contracts/stock-balances'
import type { TransferHoldSource } from './inventory.reservations.sources'
import { lotIsPickable } from './inventory.tracking.policies'

export async function assertInventoryHoldEligibility(
  tx: Prisma.TransactionClient, input: TransferHoldSource
): Promise<void> {
  const conversion = convertInventoryQuantityExact({
    quantityScaled: input.quantityScaled, quantityScale: input.quantityScale,
    baseQuantityScale: input.baseQuantityScale,
    numerator: input.conversionNumerator, denominator: input.conversionDenominator
  })
  if (conversion !== input.baseQuantityScaled || input.storageBinId && !input.storageLocationId) {
    throw new RpcFault('INVALID_REQUEST')
  }
  const where = { tenantId: input.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, warehouseId: input.warehouseId }
  const [tenant, legalEntity, branch, warehouse, location, bin, product, variant, unit, lot] = await Promise.all([
    tx.tenant.findFirst({ where: { id: input.tenantId, status: 'ACTIVE', archivedAt: null }, select: { id: true } }),
    tx.legalEntity.findFirst({ where: { tenantId: input.tenantId,
      id: input.legalEntityId, status: 'ACTIVE', archivedAt: null }, select: { id: true } }),
    tx.branch.findFirst({ where: { tenantId: input.tenantId,
      legalEntityId: input.legalEntityId, id: input.branchId,
      status: 'ACTIVE', archivedAt: null }, select: { id: true } }),
    tx.warehouse.findFirst({ where: { tenantId: where.tenantId, legalEntityId: where.legalEntityId,
        branchId: where.branchId, id: input.warehouseId },
      select: { status: true, allowReservations: true, allowTransfers: true,
        isQuarantineWarehouse: true, requireLocationTracking: true, requireBinTracking: true } }),
    input.storageLocationId ? tx.storageLocation.findFirst({
      where: { ...where, id: input.storageLocationId },
      select: { status: true, allowReservations: true, isQuarantineLocation: true }
    }) : Promise.resolve(null),
    input.storageBinId ? tx.storageBin.findFirst({
      where: { ...where, id: input.storageBinId,
        storageLocationId: input.storageLocationId ?? undefined },
      select: { status: true, allowReservations: true, isQuarantineBin: true }
    }) : Promise.resolve(null),
    tx.product.findFirst({ where: { tenantId: input.tenantId, id: input.productId },
      select: { id: true, kind: true, status: true, trackInventory: true,
        trackLots: true, trackSerialNumbers: true, allowFractionalQuantity: true,
        baseUnitId: true } }),
    tx.productVariant.findFirst({ where: { tenantId: input.tenantId,
      productId: input.productId, id: input.productVariantId }, select: { status: true } }),
    tx.unit.findFirst({ where: { id: input.unitId, status: 'ACTIVE' },
      select: { id: true, tenantId: true, ownerKey: true } }),
    input.lotId ? tx.stockLot.findFirst({ where: { tenantId: input.tenantId,
      productId: input.productId, productVariantId: input.productVariantId,
      id: input.lotId },
      select: { status: true, qualityStatus: true, isRecallAffected: true,
        expiresOn: true, requiresQualityInspection: true, warehouseId: true } }) : Promise.resolve(null)
  ])
  if (!tenant || !legalEntity || !branch || !warehouse || !product || !variant || !unit ||
    warehouse.status !== 'ACTIVE' || !warehouse.allowReservations || !warehouse.allowTransfers ||
    warehouse.isQuarantineWarehouse ||
    (warehouse.requireLocationTracking && !input.storageLocationId) ||
    (warehouse.requireBinTracking && !input.storageBinId) ||
    (input.storageLocationId && (!location || location.status !== 'ACTIVE' ||
      !location.allowReservations || location.isQuarantineLocation)) ||
    (input.storageBinId && (!bin || bin.status !== 'ACTIVE' ||
      !bin.allowReservations || bin.isQuarantineBin)) ||
    product.kind !== 'STOCK_ITEM' || product.status !== 'ACTIVE' || !product.trackInventory ||
    product.trackSerialNumbers || (product.trackLots && !input.lotId) ||
    variant.status !== 'ACTIVE' ||
    (input.lotId && (!lot || (lot.warehouseId !== null && lot.warehouseId !== input.warehouseId) ||
      !lotIsPickable(lot, new Date()))) ||
    (unit.tenantId !== null && unit.tenantId !== input.tenantId)) {
    throw new RpcFault('INVALID_REQUEST')
  }
  const [productUnit, baseUnit, conversionRow] = await Promise.all([
    tx.productUnit.findFirst({ where: { tenantId: input.tenantId, productId: input.productId,
      unitId: input.unitId, unitOwnerKey: unit.ownerKey, status: 'ACTIVE', isStockUnit: true,
      OR: [{ productVariantId: input.productVariantId }, { productVariantId: null }] },
      select: { quantityScale: true, allowFractionalQuantity: true,
        quantityStepScaled: true } }),
    product.baseUnitId ? tx.unit.findFirst({ where: { id: product.baseUnitId, status: 'ACTIVE' },
      select: { id: true, tenantId: true, ownerKey: true } }) : Promise.resolve(null),
    product.baseUnitId && product.baseUnitId !== input.unitId ? tx.unitConversion.findFirst({
      where: { tenantId: input.tenantId, productId: input.productId,
        fromUnitId: input.unitId, toUnitId: product.baseUnitId,
        status: 'ACTIVE', isExact: true,
        effectiveFrom: { lte: new Date() },
        OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: new Date() } }] },
      select: { numerator: true, denominator: true,
        resultQuantityScale: true, fromUnitOwnerKey: true, toUnitOwnerKey: true }
    }) : Promise.resolve(null)
  ])
  if (!productUnit || productUnit.quantityScale !== input.quantityScale || !baseUnit ||
    (baseUnit.tenantId !== null && baseUnit.tenantId !== input.tenantId)) {
    throw new RpcFault('INVALID_REQUEST')
  }
  if (product.baseUnitId === input.unitId) {
    if (input.conversionNumerator !== '1' || input.conversionDenominator !== '1') {
      throw new RpcFault('INVALID_REQUEST')
    }
  } else if (!conversionRow || conversionRow.numerator !== BigInt(input.conversionNumerator) ||
    conversionRow.denominator !== BigInt(input.conversionDenominator) ||
    conversionRow.fromUnitOwnerKey !== unit.ownerKey ||
    conversionRow.toUnitOwnerKey !== baseUnit.ownerKey ||
    conversionRow.resultQuantityScale !== input.baseQuantityScale) {
    throw new RpcFault('CONFLICT')
  }
  const quantity = BigInt(input.quantityScaled)
  if (productUnit.quantityStepScaled && quantity % productUnit.quantityStepScaled !== 0n ||
    !productUnit.allowFractionalQuantity && quantity % (10n ** BigInt(input.quantityScale)) !== 0n ||
    !product.allowFractionalQuantity && BigInt(input.baseQuantityScaled) %
      (10n ** BigInt(input.baseQuantityScale)) !== 0n) throw new RpcFault('INVALID_REQUEST')
  const key = deriveStockBalanceKey(input)
  const balance = await tx.stockBalance.findUnique({ where: {
    tenantId_legalEntityId_branchId_warehouseId_balanceKey: {
      tenantId: input.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, warehouseId: input.warehouseId, balanceKey: key
    } }, select: { status: true, quantityScale: true, availableQuantityScaled: true } })
  if (!balance || balance.status !== 'CURRENT') throw new RpcFault('CONFLICT')
  const requested = BigInt(input.quantityScaled) * 10n ** BigInt(balance.quantityScale)
  const divisor = 10n ** BigInt(input.quantityScale)
  if (requested % divisor !== 0n || requested / divisor > balance.availableQuantityScaled) {
    throw new RpcFault('CONFLICT')
  }
}
