// src/main/modules/purchase-returns/purchase-returns.lines.revalidate.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { isPurchaseReturnLineDraft } from '../../../shared/contracts/purchase-returns'
import type { PurchaseReturnLineDraft } from '../../../shared/contracts/purchase-returns'
import { purchaseReturnCurrencyTotals } from './purchase-returns.data'
import { calculatePurchaseReturnTotals } from './purchase-returns.policies'
import type { PurchaseReturnActor } from './purchase-returns.permission-definitions'
import { verifyPurchaseReturnSource, resolvePurchaseReturnDraftLines } from './purchase-returns.eligibility'
import { fingerprintPurchaseReturnLines } from './purchase-returns.audit'

type ReturnDocument = Prisma.PurchaseReturnGetPayload<{ include: { lines: true } }>

export async function assertPurchaseReturnLinesMatchOriginalInvoice(
  tx: Prisma.TransactionClient, actor: PurchaseReturnActor,
  document: ReturnDocument, sensitiveRead: boolean
): Promise<string> {
  if (document.tenantId !== actor.tenantId || document.lines.length < 1 ||
    document.lines.length > 100 || document.expectedLineCount !== document.lines.length ||
    document.postedLineCount !== 0 ||
    !['DRAFT', 'PENDING_APPROVAL', 'APPROVED'].includes(document.status) ||
    document.lines.some((line) => line.tenantId !== actor.tenantId ||
      line.legalEntityId !== document.legalEntityId || line.branchId !== document.branchId ||
      line.purchaseReturnId !== document.id ||
      line.originalPurchaseInvoiceId !== document.originalPurchaseInvoiceId ||
      line.status !== (document.status === 'APPROVED' ? 'APPROVED' : 'DRAFT') ||
      line.postedAt !== null || line.reversedAt !== null ||
      !Number.isSafeInteger(line.lineNumber) || line.lineNumber < 1 || line.lineNumber > document.lines.length ||
      line.disposition !== 'RETURN_TO_SUPPLIER' || !line.requiresStockMovement ||
      !line.isStockItem || line.lotNumberSnapshot !== null ||
      line.serialNumberSnapshot !== null || line.expiryDateSnapshot !== null ||
      line.discountMinor < 0n || line.discountMinor > line.grossAmountMinor || line.taxMinor < 0n ||
      line.taxableAmountMinor !== line.grossAmountMinor - line.discountMinor ||
      line.lineTotalMinor !== line.taxableAmountMinor + line.taxMinor)) throw new RpcFault('CONFLICT')
  if (new Set(document.lines.map(line => line.lineNumber)).size !== document.lines.length) throw new RpcFault('CONFLICT')
  const { invoice } = await verifyPurchaseReturnSource(
    tx, actor, document.legalEntityId, document.branchId,
    document.originalPurchaseInvoiceId, sensitiveRead
  )
  if (invoice.supplierPartyId !== document.supplierPartyId) throw new RpcFault('CONFLICT')
  const drafts: PurchaseReturnLineDraft[] = document.lines.map((line) => ({
    lineKey: line.lineKey, originalPurchaseInvoiceLineId: line.originalPurchaseInvoiceLineId,
    returnedQuantityScaled: line.returnedQuantityScaled.toString(), reason: line.reason,
    disposition: 'RETURN_TO_SUPPLIER' as const
  }))
  if (drafts.some((draft) => !isPurchaseReturnLineDraft(draft)) ||
    new Set(drafts.map((draft) => draft.lineKey)).size !== drafts.length ||
    new Set(drafts.map((draft) => draft.originalPurchaseInvoiceLineId)).size !== drafts.length) {
    throw new RpcFault('CONFLICT')
  }
  const recalculated = await resolvePurchaseReturnDraftLines(
    tx, actor, invoice, drafts, document.id
  )
  const matched = new Map(recalculated.map((item) => [item.lineKey, item]))
  if (matched.size !== document.lines.length) throw new RpcFault('CONFLICT')
  for (const line of document.lines) {
    const item = matched.get(line.lineKey)
    if (!item || line.originalPurchaseInvoiceLineId !== item.originalPurchaseInvoiceLineId ||
      line.reason !== item.reason || line.warehouseId !== item.warehouseId ||
      line.productId !== item.productId || line.productVariantId !== item.productVariantId ||
      line.unitId !== item.unitId || line.unitOwnerKey !== item.unitOwnerKey ||
      line.currencyCode !== item.currencyCode ||
      line.returnedQuantityScaled !== item.returnedQuantityScaled ||
      line.returnedBaseQuantityScaled !== item.returnedBaseQuantityScaled ||
      line.quantityScale !== item.quantityScale ||
      line.baseQuantityScale !== item.baseQuantityScale ||
      line.conversionNumerator !== item.conversionNumerator ||
      line.conversionDenominator !== item.conversionDenominator ||
      line.originalUnitPriceScaled !== item.unitPriceScaled ||
      line.returnUnitPriceScaled !== item.unitPriceScaled ||
      line.unitPriceScale !== item.unitPriceScale ||
      line.grossAmountMinor !== item.grossAmountMinor ||
      line.discountMinor !== item.discountMinor || line.taxMinor !== item.taxMinor ||
      line.lineTotalMinor !== item.lineTotalMinor ||
      line.originalInvoiceCurrencyCode !== item.currencyCode ||
      line.productNameSnapshot !== item.productNameSnapshot ||
      line.productCodeSnapshot !== item.productCodeSnapshot ||
      line.variantKeySnapshot !== item.variantKeySnapshot ||
      line.variantNameSnapshot !== item.variantNameSnapshot ||
      line.unitCodeSnapshot !== item.unitCodeSnapshot ||
      line.unitNameSnapshot !== item.unitNameSnapshot) throw new RpcFault('CONFLICT')
  }
  const expectedTotals = calculatePurchaseReturnTotals(recalculated)
  const storedTotals = purchaseReturnCurrencyTotals(document.currencyTotalsSnapshot)
  if (expectedTotals.length !== storedTotals.length || expectedTotals.some((item, index) =>
    item.currencyCode !== storedTotals[index].currencyCode ||
    item.totalMinor !== storedTotals[index].totalMinor ||
    item.grossMinor !== storedTotals[index].grossMinor ||
    item.taxMinor !== storedTotals[index].taxMinor ||
    item.discountMinor !== storedTotals[index].discountMinor)) throw new RpcFault('CONFLICT')
  return fingerprintPurchaseReturnLines(document.lines)
}
