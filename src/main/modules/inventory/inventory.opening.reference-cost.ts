// Resolve opening value only from currently applicable purchase reference prices.
import type { Prisma } from '../../../../generated/prisma/client'
import { invoicePriceListWhere } from '../pricing/pricing.invoice-options'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { chooseProductPrice } from '../pricing/pricing.product-prices.service'
import { readOpeningCurrencies } from '../pricing/pricing.exchange-rate.service'
import { makeOpeningFx, type OpeningFx } from '../../../shared/contracts/inventory-opening-fx'
import type { InvoicePriceTarget } from '../../../shared/contracts/invoice-line-selection'

type Scope = { tenantId: string; legalEntityId: string }
export interface ReferencePriceEvidence {
  readonly priceListId: string
  readonly priceListItemId: string
  readonly unitPriceScaled: string
  readonly unitPriceScale: number
}


export async function referenceOpeningQuote(tx: Prisma.TransactionClient, scope: Scope, target: InvoicePriceTarget,
  quantity: bigint, quantityScale: number) {
  const at = new Date()
  const unit = await tx.unit.findFirst({ where: { id: target.unitId, status: 'ACTIVE', archivedAt: null,
    OR: [{ tenantId: scope.tenantId }, { tenantId: null }] }, select: { ownerKey: true } })
  if (!unit) return null
  const candidates = await tx.priceList.findMany({
    where: invoicePriceListWhere(scope.tenantId, scope.legalEntityId, at, true, target),
    select: { id: true, currencyCode: true, isDefault: true, priority: true, legalEntityId: true, effectiveFrom: true, unitPriceScale: true }, take: 101
  })
  if (candidates.length > 100) return null
  const rank = (a: typeof candidates[number], b: typeof candidates[number]) =>
    Number(b.legalEntityId === scope.legalEntityId) - Number(a.legalEntityId === scope.legalEntityId) ||
    Number(b.isDefault) - Number(a.isDefault) || b.priority - a.priority || (b.effectiveFrom?.getTime() ?? 0) - (a.effectiveFrom?.getTime() ?? 0)
  candidates.sort(rank)
  let best: typeof candidates[number] | null = null
  let selected: (ReferencePriceEvidence & { currencyCode: string }) | null = null
  for (const list of candidates) {
    if (best && rank(best, list) !== 0) break
    // Opening inventory is not an order: purchase min/max quantities do not
    // constrain a stock adjustment. Select the valid price tier itself.
    const items = await tx.priceListItem.findMany({
      where: { tenantId: scope.tenantId, priceListId: list.id, currencyCode: list.currencyCode,
        productId: target.productId, unitId: target.unitId, unitOwnerKey: unit.ownerKey,
        status: 'ACTIVE', archivedAt: null, effectiveFrom: { lte: at },
        AND: [{ OR: [{ productVariantId: target.productVariantId }, { productVariantId: null }] },
          { OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: at } }] }] },
      select: { id: true, productVariantId: true, minimumQuantityScaled: true, quantityScale: true,
        priority: true, effectiveFrom: true, effectiveUntil: true, unitPriceScale: true, unitPriceScaled: true,
        minimumAllowedPriceScaled: true, maximumAllowedPriceScaled: true, taxIncluded: true },
      take: 1001
    })
    if (items.length > 1000) return null
    const choice = chooseProductPrice(items, { ...target, unitOwnerKey: unit.ownerKey,
      currencyCode: list.currencyCode, quantityScaled: quantity.toString(), quantityScale,
      at: at.toISOString(), legalEntityId: scope.legalEntityId, type: 'PURCHASE_REFERENCE', priceListId: list.id },
      quantity, at, list.unitPriceScale)
    if (choice.state === 'REVIEW') return null
    if (choice.state !== 'CURRENT' || choice.item.taxIncluded || choice.item.unitPriceScaled <= 0n) continue
    if (selected) return null
    best = list
    selected = { priceListId: list.id, priceListItemId: choice.item.id, currencyCode: list.currencyCode,
      unitPriceScaled: choice.item.unitPriceScaled.toString(), unitPriceScale: choice.item.unitPriceScale }
  }
  return selected
}

export async function findReferenceOpeningPrice(tx: Prisma.TransactionClient, scope: Scope, target: InvoicePriceTarget,
  quantity: bigint, quantityScale: number, allowHistoryFallback = false): Promise<{ currencyCode: string; fx: OpeningFx; price: ReferencePriceEvidence } | null> {
  const quote = await referenceOpeningQuote(tx, scope, target, quantity, quantityScale)
  if (!quote) return null
  let fx: OpeningFx | null
  try { fx = makeOpeningFx(await readOpeningCurrencies(tx, scope), quote.currencyCode) }
  catch (error) {
    if (allowHistoryFallback && error instanceof RpcFault && error.code === 'PRODUCT_OPENING_CURRENCY_INVALID') return null
    throw error
  }
  if (!fx) {
    if (allowHistoryFallback) return null
    throw new RpcFault('PRODUCT_OPENING_CURRENCY_INVALID')
  }
  return { currencyCode: quote.currencyCode, fx, price: {
    priceListId: quote.priceListId, priceListItemId: quote.priceListItemId,
    unitPriceScaled: quote.unitPriceScaled, unitPriceScale: quote.unitPriceScale
  } }
}
