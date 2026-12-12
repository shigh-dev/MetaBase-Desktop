// src/main/modules/pricing/pricing.resolver.ts

import type { Prisma } from '../../../../generated/prisma/client'
import { isPriceQuoteRequest } from '../../../shared/contracts/pricing'
import type { PriceQuoteRequest, PriceQuoteResult } from '../../../shared/contracts/pricing'
import { isCurrencyMinorUnits, isMoneyScale } from '../../../shared/contracts/money'
import {
  eligiblePriceList, comparePriceLists, eligiblePriceTier,
  comparePriceTiers, validPriceQuantity
} from '../../../shared/contracts/price-selection'
import { calculateLineSubtotalMinor, parseScaledInteger } from '../../platform/money/money'
import { RpcFault } from '../../platform/ipc/rpc-router'

type Tx = Prisma.TransactionClient

export async function resolvePriceQuote(
  tx: Tx, tenantId: string, request: PriceQuoteRequest
): Promise<PriceQuoteResult | null> {
  if (!isPriceQuoteRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
  const at = new Date(request.at)
  if (!Number.isFinite(at.getTime())) throw new RpcFault('INVALID_PAYLOAD')
  const quantity = parseScaledInteger(request.quantityScaled)
  const purchase = request.type === 'PURCHASE_REFERENCE'

  const [currency, product, unit, assignments, legalEntity, variant] = await Promise.all([
    tx.currency.findUnique({
      where: { code: request.currencyCode },
      select: { status: true, minorUnits: true }
    }),
    tx.product.findFirst({
      where: { tenantId, id: request.productId, status: 'ACTIVE', archivedAt: null },
      select: { isSellable: true, isPurchasable: true, hasVariants: true, allowFractionalQuantity: true }
    }),
    tx.unit.findFirst({
      where: {
        id: request.unitId, ownerKey: request.unitOwnerKey,
        status: 'ACTIVE', archivedAt: null,
        OR: [{ tenantId: null }, { tenantId }]
      },
      select: { quantityScale: true, allowsFractionalQuantity: true }
    }),
    tx.productUnit.findMany({
      where: {
        tenantId, productId: request.productId, unitId: request.unitId,
        unitOwnerKey: request.unitOwnerKey, status: 'ACTIVE', archivedAt: null,
        OR: request.productVariantId === null
          ? [{ productVariantId: null }]
          : [{ productVariantId: null }, { productVariantId: request.productVariantId }]
      },
      select: {
        productVariantId: true, isSalesUnit: true, isPurchaseUnit: true,
        quantityScale: true, allowFractionalQuantity: true, quantityStepScaled: true,
        minimumSaleQuantityScaled: true, maximumSaleQuantityScaled: true,
        minimumPurchaseQuantityScaled: true, maximumPurchaseQuantityScaled: true
      }
    }),
    request.legalEntityId
      ? tx.legalEntity.findFirst({
          where: { tenantId, id: request.legalEntityId, status: 'ACTIVE', archivedAt: null },
          select: { id: true }
        })
      : Promise.resolve(null),
    request.productVariantId === null
      ? Promise.resolve(null)
      : tx.productVariant.findFirst({
          where: {
            tenantId, id: request.productVariantId, productId: request.productId,
            status: 'ACTIVE', archivedAt: null
          },
          select: { isSellable: true, isPurchasable: true }
        })
  ])

  if (!currency || currency.status !== 'ACTIVE' || !isCurrencyMinorUnits(currency.minorUnits) ||
    !product || !unit || (request.legalEntityId && !legalEntity) ||
    unit.quantityScale !== request.quantityScale ||
    (purchase ? !product.isPurchasable : !product.isSellable) ||
    (product.hasVariants && request.productVariantId === null) ||
    (request.productVariantId !== null && (!variant || (purchase ? !variant.isPurchasable : !variant.isSellable)))) {
    return null
  }

  if (!validPriceQuantity(assignments, request.productVariantId, purchase, quantity,
    request.quantityScale, product.allowFractionalQuantity && unit.allowsFractionalQuantity)) return null

  const listRows = await tx.priceList.findMany({
    where: {
      tenantId, status: 'ACTIVE', archivedAt: null, currencyCode: request.currencyCode,
      ...(request.priceListId ? { id: request.priceListId } : { type: request.type ?? 'RETAIL' }),
      ...(request.legalEntityId
        ? { OR: [{ legalEntityId: request.legalEntityId }, { legalEntityId: null }] }
        : { legalEntityId: null })
    },
    select: { id: true, type: true, legalEntityId: true, customerGroupKey: true,
      contractReference: true, isDefault: true, priority: true, effectiveFrom: true,
      effectiveUntil: true, unitPriceScale: true, roundingMode: true }
  })

  const lists = listRows.filter((row) => eligiblePriceList(row, request, at))
    .sort((a, b) => comparePriceLists(a, b, request.legalEntityId ?? null))

  for (let offset = 0; offset < lists.length;) {
    const batch = lists.slice(offset, offset + (offset === 0 ? 1 : 32))
    offset += batch.length
    const rows = await tx.priceListItem.findMany({
      where: {
        tenantId, priceListId: { in: batch.map(list => list.id) }, productId: request.productId,
        currencyCode: request.currencyCode, status: 'ACTIVE', archivedAt: null,
        unitId: request.unitId, unitOwnerKey: request.unitOwnerKey,
        ...(request.productVariantId
          ? { OR: [{ productVariantId: request.productVariantId }, { productVariantId: null }] }
          : { productVariantId: null })
      },
      select: { id: true, priceListId: true, productVariantId: true,
        minimumQuantityScaled: true, quantityScale: true, priority: true,
        effectiveFrom: true, effectiveUntil: true, unitPriceScale: true, unitPriceScaled: true,
        minimumAllowedPriceScaled: true, maximumAllowedPriceScaled: true, taxIncluded: true }
    })

    const byList = new Map<string, typeof rows>()
    for (const row of rows) {
      const group = byList.get(row.priceListId)
      if (group) group.push(row)
      else byList.set(row.priceListId, [row])
    }
    for (const list of batch) {
      // The same comparator selects the winner without sorting every eligible tier.
      let item: typeof rows[number] | undefined
      for (const row of byList.get(list.id) ?? []) {
        if (eligiblePriceTier(row, request, quantity, at) &&
          (!item || comparePriceTiers(row, item) < 0)) item = row
      }
      if (!item) continue
      if (!isMoneyScale(item.unitPriceScale) || item.unitPriceScale !== list.unitPriceScale ||
        item.unitPriceScaled < 0n ||
        (item.minimumAllowedPriceScaled !== null && item.unitPriceScaled < item.minimumAllowedPriceScaled) ||
        (item.maximumAllowedPriceScaled !== null && item.unitPriceScaled > item.maximumAllowedPriceScaled)) {
        throw new RpcFault('CONFLICT')
      }

      const subtotalMinor = calculateLineSubtotalMinor({
        unitPriceScaled: item.unitPriceScaled.toString(), unitPriceScale: item.unitPriceScale,
        quantityScaled: request.quantityScaled, quantityScale: request.quantityScale,
        currencyMinorUnits: currency.minorUnits, roundingMode: list.roundingMode
      })

      return {
        productId: request.productId, productVariantId: request.productVariantId,
        currencyCode: request.currencyCode, currencyMinorUnits: currency.minorUnits,
        quantityScaled: request.quantityScaled, quantityScale: request.quantityScale,
        priceListId: list.id, priceListItemId: item.id,
        unitPriceScaled: item.unitPriceScaled.toString(), unitPriceScale: item.unitPriceScale,
        subtotalMinor: subtotalMinor.toString(), taxIncluded: item.taxIncluded,
        roundingMode: list.roundingMode, effectiveAt: at.toISOString()
      }
    }
  }
  return null
}
