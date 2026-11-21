// Repo: src/main/modules/purchasing/purchasing.orders.eligibility.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { convertInventoryQuantityExact } from '../../../shared/contracts/purchasing-validation'
import type { PurchaseOrderLineDraft } from '../../../shared/contracts/purchase-orders'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { resolvePurchaseSubtotal } from './purchasing.policies'
import type { ResolvedPurchaseOrderLine } from './purchasing.policies'

type Tx = Prisma.TransactionClient

export async function verifyPurchaseOrderScope(
  tx: Tx, actor: PurchasingActor, legalEntityId: string, branchId: string
): Promise<void> {
  const [tenant, entity, branch] = await Promise.all([
    tx.tenant.findFirst({ where: { id: actor.tenantId, status: 'ACTIVE', archivedAt: null },
      select: { id: true } }),
    tx.legalEntity.findFirst({ where: { tenantId: actor.tenantId,
      id: legalEntityId, status: 'ACTIVE', archivedAt: null }, select: { id: true } }),
    tx.branch.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId, id: branchId, status: 'ACTIVE', archivedAt: null },
      select: { id: true } })
  ])
  if (!tenant || !entity || !branch) throw new RpcFault('INVALID_REQUEST')
}

export async function verifyPurchaseSupplier(
  tx: Tx, actor: PurchasingActor, supplierPartyId: string, sensitiveRead: boolean
): Promise<void> {
  const party = await tx.party.findFirst({
    where: { id: supplierPartyId, tenantId: actor.tenantId },
    select: { status: true, privacyLevel: true, isSensitive: true,
      mergedIntoPartyId: true }
  })
  if (!party || party.status !== 'ACTIVE' || party.mergedIntoPartyId !== null) {
    throw new RpcFault('INVALID_REQUEST')
  }
  if ((party.isSensitive || party.privacyLevel !== 'TENANT') && !sensitiveRead) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const role = await tx.partyRole.findFirst({ where: {
    tenantId: actor.tenantId, partyId: supplierPartyId,
    roleType: 'SUPPLIER', status: 'ACTIVE'
  }, select: { id: true } })
  if (!role) throw new RpcFault('INVALID_REQUEST')
}

export async function verifyPurchaseReceivingWarehouse(
  tx: Tx, actor: PurchasingActor, legalEntityId: string, branchId: string,
  receivingWarehouseId: string | null
): Promise<void> {
  if (receivingWarehouseId === null) return
  const warehouse = await tx.warehouse.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId, branchId,
    id: receivingWarehouseId, status: 'ACTIVE', archivedAt: null,
    allowReceiving: true, allowPurchaseReceiving: true, isVirtualWarehouse: false
  }, select: { id: true } })
  if (!warehouse) throw new RpcFault('INVALID_REQUEST')
}

/** Validate actual product/variant/unit/price/FX-free currency at write time. */
export async function resolvePurchaseOrderLine(
  tx: Tx, actor: PurchasingActor, input: PurchaseOrderLineDraft, at: Date
): Promise<ResolvedPurchaseOrderLine> {
  const [product, variant, unit, currency] = await Promise.all([
    tx.product.findFirst({ where: {
      tenantId: actor.tenantId, id: input.productId, status: 'ACTIVE',
      isPurchasable: true, kind: 'STOCK_ITEM', trackInventory: true
    }, select: { id: true, code: true, name: true, baseUnitId: true,
      trackLots: true, trackSerialNumbers: true, requiresExpiryDate: true,
      allowFractionalQuantity: true } }),
    tx.productVariant.findFirst({ where: {
      tenantId: actor.tenantId, productId: input.productId,
      id: input.productVariantId, status: 'ACTIVE', isPurchasable: true
    }, select: { id: true, variantKey: true, displayName: true, name: true } }),
    tx.unit.findFirst({ where: { id: input.unitId, status: 'ACTIVE' },
      select: { id: true, tenantId: true, ownerKey: true,
        code: true, name: true, quantityScale: true,
        allowsFractionalQuantity: true } }),
    tx.currency.findFirst({ where: { code: input.currencyCode, status: 'ACTIVE' },
      select: { code: true, minorUnits: true } })
  ])
  if (!product || !variant || !unit || !currency || !product.baseUnitId ||
    (unit.tenantId !== null && unit.tenantId !== actor.tenantId)) {
    throw new RpcFault('INVALID_REQUEST')
  }
  if (currency.minorUnits < 0 || currency.minorUnits > 6) throw new RpcFault('INVALID_REQUEST')
  const baseUnit = await tx.unit.findFirst({ where: { id: product.baseUnitId,
    status: 'ACTIVE' }, select: { id: true, tenantId: true, ownerKey: true,
    quantityScale: true } })
  if (!baseUnit || (baseUnit.tenantId !== null && baseUnit.tenantId !== actor.tenantId)) {
    throw new RpcFault('INVALID_REQUEST')
  }
  if (unit.quantityScale !== input.quantityScale ||
    baseUnit.quantityScale !== input.baseQuantityScale) throw new RpcFault('INVALID_REQUEST')

  const units = await tx.productUnit.findMany({ where: {
    tenantId: actor.tenantId, productId: product.id, unitId: unit.id,
    unitOwnerKey: unit.ownerKey, status: 'ACTIVE', isPurchaseUnit: true,
    OR: [{ productVariantId: variant.id }, { productVariantId: null }]
  }, select: { productVariantId: true, quantityScale: true,
    quantityStepScaled: true, minimumPurchaseQuantityScaled: true,
    maximumPurchaseQuantityScaled: true, allowFractionalQuantity: true }, take: 3 })
  const exact = units.filter((row) => row.productVariantId === variant.id)
  const applicable = exact.length ? exact : units.filter((row) => row.productVariantId === null)
  if (applicable.length !== 1) throw new RpcFault('INVALID_REQUEST')
  const purchaseUnit = applicable[0]
  const quantity = BigInt(input.orderedQuantityScaled)
  if (purchaseUnit.quantityScale !== input.quantityScale ||
    purchaseUnit.quantityStepScaled !== null &&
      (purchaseUnit.quantityStepScaled <= 0n || quantity % purchaseUnit.quantityStepScaled !== 0n) ||
    purchaseUnit.minimumPurchaseQuantityScaled !== null &&
      quantity < purchaseUnit.minimumPurchaseQuantityScaled ||
    purchaseUnit.maximumPurchaseQuantityScaled !== null &&
      quantity > purchaseUnit.maximumPurchaseQuantityScaled ||
    !purchaseUnit.allowFractionalQuantity && quantity % (10n ** BigInt(input.quantityScale)) !== 0n ||
    !unit.allowsFractionalQuantity && quantity % (10n ** BigInt(input.quantityScale)) !== 0n ||
    !product.allowFractionalQuantity && quantity % (10n ** BigInt(input.quantityScale)) !== 0n) {
    throw new RpcFault('INVALID_REQUEST')
  }

  if (unit.id === baseUnit.id) {
    if (BigInt(input.conversionNumerator) !== BigInt(input.conversionDenominator)) {
      throw new RpcFault('INVALID_REQUEST')
    }
  } else {
    const rows = await tx.unitConversion.findMany({ where: {
      tenantId: actor.tenantId, productId: product.id, status: 'ACTIVE', isExact: true,
      fromUnitId: unit.id, fromUnitOwnerKey: unit.ownerKey,
      toUnitId: baseUnit.id, toUnitOwnerKey: baseUnit.ownerKey,
      effectiveFrom: { lte: at },
      OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: at } }]
    }, select: { numerator: true, denominator: true }, take: 2 })
    if (rows.length !== 1 ||
      rows[0].numerator !== BigInt(input.conversionNumerator) ||
      rows[0].denominator !== BigInt(input.conversionDenominator)) {
      throw new RpcFault('INVALID_REQUEST')
    }
  }
  const base = convertInventoryQuantityExact({
    quantityScaled: input.orderedQuantityScaled, quantityScale: input.quantityScale,
    baseQuantityScale: input.baseQuantityScale, numerator: input.conversionNumerator,
    denominator: input.conversionDenominator
  })
  if (!base || BigInt(base) <= 0n) throw new RpcFault('INVALID_REQUEST')
  return {
    input, productCode: product.code, productName: product.name,
    variantKey: variant.variantKey,
    variantName: variant.displayName ?? variant.name,
    unitOwnerKey: unit.ownerKey, unitCode: unit.code, unitName: unit.name,
    baseQuantityScaled: BigInt(base),
    subtotalMinor: resolvePurchaseSubtotal(input, currency.minorUnits),
    requiresLotTracking: product.trackLots,
    requiresSerialTracking: product.trackSerialNumbers,
    requiresExpiryDate: product.requiresExpiryDate
  }
}
