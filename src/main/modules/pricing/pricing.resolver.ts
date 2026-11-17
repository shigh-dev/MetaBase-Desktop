// src/main/modules/pricing/pricing.resolver.ts

import type { Prisma } from '../../../../generated/prisma/client'
import type { PriceQuoteRequest, PriceQuoteResult } from '../../../shared/contracts/pricing'
import { calculateLineSubtotalMinor, parseScaledInteger } from '../../platform/money/money'
import { RpcFault } from '../../platform/ipc/rpc-router'

type Tx = Prisma.TransactionClient

function contains(at: Date, from: Date | null, until: Date | null): boolean {
  return (from === null || from <= at) && (until === null || at < until)
}
function enoughQuantity(
  requested: bigint, requestedScale: number,
  minimum: bigint, minimumScale: number
): boolean {
  return requested * 10n ** BigInt(minimumScale) >=
    minimum * 10n ** BigInt(requestedScale)
}


export async function resolvePriceQuote(
  tx: Tx,
  tenantId: string,
  request: PriceQuoteRequest
): Promise<PriceQuoteResult | null> {
  const at = new Date(request.at)
  if (!Number.isFinite(at.getTime())) throw new RpcFault('INVALID_PAYLOAD')

  const [currency, product, productUnit, legalEntity] = await Promise.all([
    tx.currency.findUnique({
      where: { code: request.currencyCode },
      select: { status: true, minorUnits: true }
    }),
    tx.product.findFirst({
      where: { tenantId, id: request.productId, status: 'ACTIVE', archivedAt: null },
      select: { isSellable: true, isPurchasable: true }
    }),
    tx.productUnit.findFirst({
      where: {
        tenantId, productId: request.productId,
        unitId: request.unitId, unitOwnerKey: request.unitOwnerKey,
        status: 'ACTIVE',
        OR: request.productVariantId === null
          ? [{ productVariantId: null }]
          : [{ productVariantId: null }, { productVariantId: request.productVariantId }]
      }, select: { id: true }
    }),
    request.legalEntityId
      ? tx.legalEntity.findFirst({
          where: { tenantId, id: request.legalEntityId, status: 'ACTIVE', archivedAt: null },
          select: { id: true }
        })
      : Promise.resolve({ id: 'TENANT' })
  ])

  if (!currency || currency.status !== 'ACTIVE' || !product ||
      !productUnit || !legalEntity || currency.minorUnits < 0 ||
      currency.minorUnits > 9) return null

  if (request.productVariantId !== null) {
    const variant = await tx.productVariant.findFirst({
      where: {
        tenantId, id: request.productVariantId, productId: request.productId,
        status: 'ACTIVE', archivedAt: null
      }, select: { id: true }
    })
    if (!variant) return null
  }

  const listRows = await tx.priceList.findMany({
    where: {
      tenantId, status: 'ACTIVE', currencyCode: request.currencyCode,
      ...(request.priceListId ? { id: request.priceListId } : {}),
      ...(!request.priceListId ? { type: request.type ?? 'RETAIL' } : {}),
      ...(request.legalEntityId
        ? { OR: [{ legalEntityId: request.legalEntityId }, { legalEntityId: null }] }
        : { legalEntityId: null })
    }
  })

  const eligibleLists = listRows.filter((list) => {
    if (!contains(at, list.effectiveFrom, list.effectiveUntil)) return false
    if (list.customerGroupKey !== null &&
        list.customerGroupKey !== (request.customerGroupKey ?? null)) return false
    if (list.type === 'PURCHASE_REFERENCE') return product.isPurchasable
    return product.isSellable
  })

  eligibleLists.sort((a, b) =>
    Number(b.legalEntityId === request.legalEntityId && b.legalEntityId !== null) -
    Number(a.legalEntityId === request.legalEntityId && a.legalEntityId !== null) ||
    Number(b.customerGroupKey !== null) - Number(a.customerGroupKey !== null) ||
    Number(b.isDefault) - Number(a.isDefault) ||
    b.priority - a.priority ||
    (b.effectiveFrom?.getTime() ?? 0) - (a.effectiveFrom?.getTime() ?? 0) ||
    a.id.localeCompare(b.id)
  )

  const quantity = parseScaledInteger(request.quantityScaled)
  if (quantity <= 0n) throw new RpcFault('INVALID_PAYLOAD')

  for (const list of eligibleLists) {
    const rows = await tx.priceListItem.findMany({
      where: {
        tenantId, priceListId: list.id, productId: request.productId,
        currencyCode: request.currencyCode, status: 'ACTIVE',
        unitId: request.unitId, unitOwnerKey: request.unitOwnerKey,
        ...(request.productVariantId
          ? { OR: [{ productVariantId: request.productVariantId }, { productVariantId: null }] }
          : { productVariantId: null })
      }
    })
    const candidates = rows.filter((row) =>
      contains(at, row.effectiveFrom, row.effectiveUntil) &&
      enoughQuantity(
        quantity, request.quantityScale,
        row.minimumQuantityScaled, row.quantityScale
      )
    )

    candidates.sort((a, b) => {
      const variantDifference =
        Number(b.productVariantId !== null) - Number(a.productVariantId !== null)
      if (variantDifference !== 0) return variantDifference
      if (a.priority !== b.priority) return b.priority - a.priority
      // Exact rational comparison of tier thresholds across quantity scales.
      const left = a.minimumQuantityScaled * 10n ** BigInt(b.quantityScale)
      const right = b.minimumQuantityScaled * 10n ** BigInt(a.quantityScale)
      if (left !== right) return left > right ? -1 : 1
      const timeDifference = b.effectiveFrom.getTime() - a.effectiveFrom.getTime()
      return timeDifference || a.id.localeCompare(b.id)
    })

    const item = candidates[0]
    if (!item) continue
    const subtotalMinor = calculateLineSubtotalMinor({
      unitPriceScaled: item.unitPriceScaled.toString(),
      unitPriceScale: item.unitPriceScale,
      quantityScaled: request.quantityScaled,
      quantityScale: request.quantityScale,
      currencyMinorUnits: currency.minorUnits,
      roundingMode: list.roundingMode
    })

    return {
      productId: request.productId,
      productVariantId: request.productVariantId,
      currencyCode: request.currencyCode,
      currencyMinorUnits: currency.minorUnits,
      quantityScaled: request.quantityScaled,
      quantityScale: request.quantityScale,
      priceListId: list.id, priceListItemId: item.id,
      unitPriceScaled: item.unitPriceScaled.toString(),
      unitPriceScale: item.unitPriceScale,
      subtotalMinor: subtotalMinor.toString(),
      taxIncluded: item.taxIncluded,
      roundingMode: list.roundingMode,
      effectiveAt: at.toISOString()
    }
  }

  return null
}
