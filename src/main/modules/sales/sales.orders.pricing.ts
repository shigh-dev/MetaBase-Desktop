// src/main/modules/sales/sales.orders.pricing.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { resolvePriceQuote } from '../pricing/pricing.resolver'
import { isInventoryPositiveInt64, isSalesExactBaseQuantity,
  INVENTORY_INT64_MAX } from '../../../shared/contracts/sales/sales-validation'
import type { SalesOrderLineDraft } from '../../../shared/contracts/sales/sales-orders'
import type { SalesActor } from './sales.permission-definitions'
import type { ResolvedSalesOrderLine } from './sales.policies'

type Tx = Prisma.TransactionClient

export async function resolveSalesOrderLine(
  tx: Tx, actor: SalesActor, input: SalesOrderLineDraft,
  legalEntityId: string, at: Date
): Promise<ResolvedSalesOrderLine> {
  const [product, variant, unit, currency] = await Promise.all([
    tx.product.findFirst({ where: {
      tenantId: actor.tenantId, id: input.productId, status: 'ACTIVE',
      archivedAt: null, isSellable: true, kind: 'STOCK_ITEM', trackInventory: true
    }, select: { id: true, code: true, name: true, baseUnitId: true,
      trackLots: true, trackSerialNumbers: true, requiresExpiryDate: true,
      allowFractionalQuantity: true } }),
    tx.productVariant.findFirst({ where: {
      tenantId: actor.tenantId, productId: input.productId,
      id: input.productVariantId, status: 'ACTIVE', archivedAt: null,
      isSellable: true
    }, select: { id: true, variantKey: true, name: true, displayName: true } }),
    tx.unit.findFirst({ where: { id: input.unitId, status: 'ACTIVE', archivedAt: null },
      select: { id: true, ownerKey: true, tenantId: true,
        code: true, name: true, quantityScale: true,
        allowsFractionalQuantity: true } }),
    tx.currency.findFirst({ where: { code: input.currencyCode, status: 'ACTIVE' },
      select: { code: true, minorUnits: true } })
  ])
  if (!product || !product.baseUnitId || !variant || !unit || !currency ||
    (unit.tenantId !== null && unit.tenantId !== actor.tenantId) ||
    currency.minorUnits < 0 || currency.minorUnits > 6 ||
    unit.quantityScale !== input.quantityScale) throw new RpcFault('INVALID_REQUEST')
  const base = await tx.unit.findFirst({ where: {
    id: product.baseUnitId, status: 'ACTIVE', archivedAt: null
  }, select: { id: true, ownerKey: true, tenantId: true, quantityScale: true } })
  if (!base || (base.tenantId !== null && base.tenantId !== actor.tenantId) ||
    base.quantityScale !== input.baseQuantityScale) throw new RpcFault('INVALID_REQUEST')
  const units = await tx.productUnit.findMany({ where: {
    tenantId: actor.tenantId, productId: product.id,
    unitId: unit.id, unitOwnerKey: unit.ownerKey, status: 'ACTIVE',
    archivedAt: null, isSalesUnit: true,
    OR: [{ productVariantId: variant.id }, { productVariantId: null }]
  }, select: { productVariantId: true, quantityScale: true,
    quantityStepScaled: true, minimumSaleQuantityScaled: true,
    maximumSaleQuantityScaled: true, allowFractionalQuantity: true }, take: 3 })
  const exact = units.filter((row) => row.productVariantId === variant.id)
  const applicable = exact.length ? exact : units.filter((row) => row.productVariantId === null)
  const quantity = BigInt(input.orderedQuantityScaled)
  if (applicable.length !== 1) throw new RpcFault('INVALID_REQUEST')
  const salesUnit = applicable[0]
  const whole = 10n ** BigInt(input.quantityScale)
  if (salesUnit.quantityScale !== input.quantityScale ||
    (salesUnit.quantityStepScaled !== null &&
      (salesUnit.quantityStepScaled <= 0n || quantity % salesUnit.quantityStepScaled !== 0n)) ||
    (salesUnit.minimumSaleQuantityScaled !== null && quantity < salesUnit.minimumSaleQuantityScaled) ||
    (salesUnit.maximumSaleQuantityScaled !== null && quantity > salesUnit.maximumSaleQuantityScaled) ||
    ((!product.allowFractionalQuantity || !unit.allowsFractionalQuantity ||
      !salesUnit.allowFractionalQuantity) && quantity % whole !== 0n)) {
    throw new RpcFault('INVALID_REQUEST')
  }
  if (unit.id === base.id) {
    if (BigInt(input.conversionNumerator) !== BigInt(input.conversionDenominator)) {
      throw new RpcFault('INVALID_REQUEST')
    }
  } else {
    const conversions = await tx.unitConversion.findMany({ where: {
      tenantId: actor.tenantId, productId: product.id,
      status: 'ACTIVE', isExact: true,
      fromUnitId: unit.id, fromUnitOwnerKey: unit.ownerKey,
      toUnitId: base.id, toUnitOwnerKey: base.ownerKey,
      effectiveFrom: { lte: at },
      OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: at } }]
    }, select: { numerator: true, denominator: true }, take: 2 })
    if (conversions.length !== 1 ||
      conversions[0].numerator !== BigInt(input.conversionNumerator) ||
      conversions[0].denominator !== BigInt(input.conversionDenominator)) {
      throw new RpcFault('INVALID_REQUEST')
    }
  }
  const baseQuantity = isSalesExactBaseQuantity(input)
  if (!baseQuantity) throw new RpcFault('INVALID_REQUEST')
  if (input.priceListId) {
    const selected = await tx.priceList.findFirst({ where: {
      tenantId: actor.tenantId, id: input.priceListId, status: 'ACTIVE',
      type: { not: 'PURCHASE_REFERENCE' },
      OR: [{ legalEntityId }, { legalEntityId: null }]
    }, select: { id: true } })
    if (!selected) throw new RpcFault('INVALID_REQUEST')
  }
  const quote = await resolvePriceQuote(tx, actor.tenantId, {
    productId: product.id, productVariantId: variant.id,
    unitId: unit.id, unitOwnerKey: unit.ownerKey,
    currencyCode: input.currencyCode,
    quantityScaled: input.orderedQuantityScaled, quantityScale: input.quantityScale,
    at: at.toISOString(), legalEntityId,
    type: 'RETAIL', priceListId: input.priceListId ?? null
  })
  if (!quote || quote.taxIncluded ||
    quote.currencyCode !== input.currencyCode ||
    quote.productId !== product.id ||
    quote.productVariantId !== variant.id ||
    quote.quantityScaled !== input.orderedQuantityScaled ||
    quote.quantityScale !== input.quantityScale ||
    !isInventoryPositiveInt64(quote.unitPriceScaled) ||
    !/^(0|[1-9][0-9]{0,18})$/.test(quote.subtotalMinor) ||
    BigInt(quote.subtotalMinor) > INVENTORY_INT64_MAX) {
    throw new RpcFault('INVALID_REQUEST')
  }
  return {
    input, productCode: product.code, productName: product.name,
    variantKey: variant.variantKey, variantName: variant.displayName ?? variant.name,
    unitOwnerKey: unit.ownerKey, unitCode: unit.code, unitName: unit.name,
    orderedBaseQuantityScaled: BigInt(baseQuantity),
    unitPriceScaled: BigInt(quote.unitPriceScaled), unitPriceScale: quote.unitPriceScale,
    grossAmountMinor: BigInt(quote.subtotalMinor), priceListId: quote.priceListId,
    priceListItemId: quote.priceListItemId,
    requiresLotTracking: product.trackLots,
    requiresSerialTracking: product.trackSerialNumbers,
    requiresExpiryCheck: product.requiresExpiryDate
  }
}

export async function resolveSalesOrderLines(
  tx: Tx, actor: SalesActor, lines: readonly SalesOrderLineDraft[],
  legalEntityId: string, at: Date
): Promise<readonly ResolvedSalesOrderLine[]> {
  const cache = new Map<string, ResolvedSalesOrderLine>()
  const result: ResolvedSalesOrderLine[] = []
  for (const input of lines) {
    const key = JSON.stringify([
      input.productId, input.productVariantId, input.unitId,
      input.currencyCode, input.orderedQuantityScaled, input.quantityScale,
      input.baseQuantityScale, input.conversionNumerator,
      input.conversionDenominator, input.priceListId ?? null
    ])
    const previous = cache.get(key)
    if (previous) {
      result.push({ ...previous, input })
      continue
    }
    const resolved = await resolveSalesOrderLine(tx, actor, input, legalEntityId, at)
    cache.set(key, resolved)
    result.push(resolved)
  }
  return result
}
