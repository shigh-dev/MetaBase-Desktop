// src/main/modules/inventory/inventory.weighted-average-cost.service.ts
import { OperationFault } from '../../platform/ipc/operation-fault'
import { verifyOpeningMovementCost, verifyOpeningReversalCost } from './inventory.opening.valuation'
import { createHash } from 'node:crypto'
import { isInventoryRecord } from '../../../shared/contracts/inventory-validation'
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { balanceIdentityWhere, rescaleStockQuantity, assertInventoryInt64 } from './inventory.balances.projection'
import { deriveStockBalanceKey } from '../../../shared/contracts/stock-balances'
import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'
import { inspectPurchaseInvoiceIntegrity } from '../purchasing/purchasing.invoices.integrity'
import type { SalesActor } from '../sales/sales.permission-definitions'

export function allocateWeightedAverageIssueCost(value: bigint, quantity: bigint, issue: bigint): bigint {
  if (value < 0n || quantity <= 0n || issue <= 0n || issue > quantity) throw new RpcFault('CONFLICT')
  return assertInventoryInt64((value * issue + quantity / 2n) / quantity)
}

type StockCostIdentity = Pick<StockMovementDraft, 'tenantId' | 'legalEntityId' | 'branchId' | 'warehouseId' |
  'productId' | 'productVariantId' | 'unitId' | 'storageLocationId' | 'storageBinId' | 'lotId' |
  'conversionNumerator' | 'conversionDenominator' | 'effectiveAt'>

export interface VerifiedWeightedAverageStock {
  readonly valueMinor: bigint
  readonly quantityScaled: bigint
  readonly availableQuantityScaled: bigint
  readonly quantityScale: number
  readonly currencyCode: string
  readonly movementCount: number
  readonly lastMovementPostedAt: Date
}

export async function readVerifiedWeightedAverageStock(tx: Prisma.TransactionClient, actor: SalesActor,
  draft: StockCostIdentity, checkBudget: () => void = () => {}): Promise<VerifiedWeightedAverageStock> {
  checkBudget()
  const effectiveTime = Date.parse(draft.effectiveAt)
  if (draft.tenantId !== actor.tenantId || !Number.isFinite(effectiveTime)) throw new RpcFault('CONFLICT')
  const scope = { tenantId: actor.tenantId, legalEntityId: draft.legalEntityId, branchId: draft.branchId }
  const [settings, product, balance] = await Promise.all([
    tx.legalEntitySettings.findFirst({ where: { tenantId: actor.tenantId, legalEntityId: draft.legalEntityId },
      select: { functionalCurrencyCode: true, inventoryValuationMethod: true, moneyRoundingMode: true } }),
    tx.product.findFirst({ where: { tenantId: actor.tenantId, id: draft.productId }, select: { baseUnitId: true } }),
    tx.stockBalance.findFirst({ where: { ...balanceIdentityWhere(draft), balanceKey: deriveStockBalanceKey(draft) } })
  ])
  checkBudget()
  if (!settings || settings.inventoryValuationMethod !== 'WEIGHTED_AVERAGE' || settings.moneyRoundingMode !== 'HALF_UP' ||
    !product || product.baseUnitId !== draft.unitId || draft.conversionNumerator !== '1' ||
    draft.conversionDenominator !== '1' || !balance || balance.status !== 'CURRENT' ||
    balance.inventoryValueMinor !== null || balance.valuationCurrencyCode !== null ||
    balance.valuationMethodSnapshot !== null || balance.sourceLedgerHash !== null ||
    balance.sourceMovementCount < 1n || balance.sourceMovementCount > 1000n) throw new RpcFault('CONFLICT')
  const movements = await tx.stockMovement.findMany({ where: { ...scope, warehouseId: draft.warehouseId,
    productId: draft.productId, productVariantId: draft.productVariantId },
    orderBy: [{ postedAt: 'asc' }, { id: 'asc' }], take: Number(balance.sourceMovementCount) + 1 })
  checkBudget()
  if (balance.sourceMovementCount !== BigInt(movements.length)) throw new RpcFault('CONFLICT')
  const currency = settings.functionalCurrencyCode
  let quantity = 0n, value = 0n, lastTime = -1, latestInvoiceTime = -1
  const scale = balance.quantityScale
  // Fetch exact delivery audit evidence in bounded batches within this transaction.
  // No audit event is trusted until the per-movement hash and snapshot checks below.
  const issueDocumentIds = [...new Set(movements.filter(m => m.movementType === 'SALES_ISSUE' &&
    m.sourceType === 'DELIVERY_NOTE' && m.quantityDeltaScaled < 0n).map(m => m.sourceDocumentId))]
  const issueEvents = new Map<string, { afterSnapshot: Prisma.JsonValue | null; afterStateHash: string | null }>()
  for (let offset = 0; offset < issueDocumentIds.length; offset += 32) {
    checkBudget()
    const ids = issueDocumentIds.slice(offset, offset + 32)
    const events = await tx.auditEvent.findMany({ where: { ...scope, resourceType: 'DELIVERY_NOTE',
      resourceId: { in: ids }, actionCode: 'SALES_DELIVERY_POST_STOCK', outcome: 'SUCCESS' },
      select: { resourceId: true, afterSnapshot: true, afterStateHash: true }, take: ids.length + 1 })
    checkBudget()
    if (events.length !== ids.length) throw new RpcFault('CONFLICT')
    for (const event of events) {
      if (issueEvents.has(event.resourceId)) throw new RpcFault('CONFLICT')
      issueEvents.set(event.resourceId, event)
    }
  }
  for (const movement of movements) {
    checkBudget()
    const timestamp = movement.postedAt.getTime()
    if (timestamp <= lastTime || movement.unitId !== draft.unitId || movement.storageLocationId !== null ||
      movement.storageBinId !== null || movement.lotId !== null || movement.serialNumberId !== null ||
      (movement.reversesMovementId !== null && movement.movementType !== 'REVERSAL') || movement.conversionNumerator !== 1n || movement.conversionDenominator !== 1n ||
      movement.effectiveAt.getTime() !== movement.occurredAt.getTime() ||
      movement.effectiveAt.getTime() > timestamp || timestamp > effectiveTime) throw new RpcFault('CONFLICT')
    lastTime = timestamp
    const delta = rescaleStockQuantity(movement.quantityDeltaScaled, movement.quantityScale, scale)
    if (delta !== rescaleStockQuantity(movement.baseQuantityDeltaScaled, movement.baseQuantityScale, scale)) throw new RpcFault('CONFLICT')
    if (movement.movementType === 'OPENING' && delta > 0n) {
      if (quantity !== 0n || value !== 0n || movement !== movements[0]) throw new RpcFault('CONFLICT')
      value = movements.length === 2 && movements[1].movementType === 'REVERSAL'
        ? await verifyOpeningReversalCost(tx, movement, movements[1], currency, effectiveTime)
        : await verifyOpeningMovementCost(tx, movement, currency, effectiveTime)
      quantity = delta
    } else if (movement.movementType === 'REVERSAL' && movements.length === 2 &&
      movement === movements[1] && movements[0].movementType === 'OPENING' && delta === -quantity &&
      movement.totalCostMinor === value) {
      // The opening branch already verified the complete linked reversal pair.
      quantity = 0n
      value = 0n
    } else if (movement.movementType === 'PURCHASE_RECEIPT' && movement.sourceType === 'GOODS_RECEIPT' && delta > 0n &&
      movement.goodsReceiptId && movement.sourceDocumentId === movement.goodsReceiptId && movement.sourceEventId === movement.goodsReceiptId) {
      const receipts = await tx.goodsReceiptLine.findMany({ where: { ...scope, goodsReceiptId: movement.goodsReceiptId,
        lineKey: movement.sourceLineKey, warehouseId: draft.warehouseId }, select: { id: true }, take: 2 })
      if (receipts.length !== 1) throw new RpcFault('CONFLICT')
      const invoices = await tx.purchaseInvoice.findMany({ where: { ...scope, status: 'POSTED', source: 'GOODS_RECEIPT',
        sourceEventId: movement.goodsReceiptId }, include: { lines: true }, take: 2 })
      if (invoices.length !== 1) throw new RpcFault('CONFLICT')
      const invoice = invoices[0]
      const integrity = await inspectPurchaseInvoiceIntegrity(tx, actor, invoice)
      const lines = invoice.lines.filter(line => line.goodsReceiptLineId === receipts[0].id)
      if (!integrity.valid || !integrity.payablesPosted || !invoice.postedAt || invoice.postedAt.getTime() > effectiveTime ||
        lines.length !== 1) throw new RpcFault('CONFLICT')
      const line = lines[0]
      if (line.currencyCode !== currency || line.unitId !== movement.unitId || line.productId !== movement.productId ||
        line.productVariantId !== movement.productVariantId || line.invoicedQuantityScaled !== movement.quantityDeltaScaled ||
        line.quantityScale !== movement.quantityScale || line.taxMinor !== 0n || line.isTaxIncluded ||
        line.grossAmountMinor <= 0n || line.discountMinor < 0n || line.discountMinor >= line.grossAmountMinor) throw new RpcFault('CONFLICT')
      latestInvoiceTime = Math.max(latestInvoiceTime, invoice.postedAt.getTime())
      const cost = line.grossAmountMinor - line.discountMinor
      if (movement.totalCostMinor !== null && (movement.totalCostMinor !== cost || movement.costCurrencyCode !== currency ||
        movement.valuationMethodSnapshot !== 'WEIGHTED_AVERAGE')) throw new RpcFault('CONFLICT')
      value = assertInventoryInt64(value + cost)
      quantity = assertInventoryInt64(quantity + delta)
    } else if (movement.movementType === 'SALES_ISSUE' && movement.sourceType === 'DELIVERY_NOTE' && delta < 0n) {
      if (latestInvoiceTime > timestamp || movement.costCurrencyCode !== currency ||
        movement.valuationMethodSnapshot !== 'WEIGHTED_AVERAGE' || movement.totalCostMinor !== allocateWeightedAverageIssueCost(value, quantity, -delta)) throw new RpcFault('CONFLICT')
      const delivered = await tx.deliveryNoteLine.findMany({ where: { ...scope, deliveryNoteId: movement.sourceDocumentId,
        sourceStockMovementId: movement.id, sourceStockMovementEventId: movement.eventId, status: 'POSTED',
        productId: draft.productId, productVariantId: draft.productVariantId, unitId: draft.unitId,
        lineKey: movement.sourceLineKey, warehouseId: draft.warehouseId,
        postedQuantityScaled: -movement.quantityDeltaScaled, postedBaseQuantityScaled: -movement.baseQuantityDeltaScaled,
        quantityScale: movement.quantityScale, baseQuantityScale: movement.baseQuantityScale,
        deliveryNote: { is: { status: 'POSTED' } } },
        select: { id: true }, take: 2 })
      const event = issueEvents.get(movement.sourceDocumentId)
      const snapshot = event?.afterSnapshot
      if (delivered.length !== 1 || !event || !isInventoryRecord(snapshot) ||
        snapshot.status !== 'POSTED' || !Array.isArray(snapshot.costEvidence) ||
        event.afterStateHash !== createHash('sha256').update(JSON.stringify(snapshot), 'utf8').digest('hex')) throw new RpcFault('CONFLICT')
      const evidence = snapshot.costEvidence.filter(row => isInventoryRecord(row) && row.movementId === movement.id)
      const entry = evidence[0]
      if (evidence.length !== 1 || !isInventoryRecord(entry) || entry.eventId !== movement.eventId ||
        entry.totalCostMinor !== movement.totalCostMinor.toString() || entry.currencyCode !== currency ||
        entry.valuationMethod !== 'WEIGHTED_AVERAGE' || entry.quantityDeltaScaled !== movement.quantityDeltaScaled.toString() ||
        entry.quantityScale !== movement.quantityScale) throw new RpcFault('CONFLICT')
      value -= movement.totalCostMinor
      quantity += delta
    } else if (movement.movementType === 'SALES_RETURN_RECEIPT' && movement.sourceType === 'SALES_RETURN' && delta > 0n) {
      if (latestInvoiceTime > timestamp || !movement.salesReturnId || movement.sourceDocumentId !== movement.salesReturnId ||
        movement.sourceEventId !== movement.salesReturnId || movement.totalCostMinor === null || movement.totalCostMinor < 0n ||
        movement.costCurrencyCode !== currency || movement.valuationMethodSnapshot !== 'WEIGHTED_AVERAGE') throw new RpcFault('CONFLICT')
      const { verifySalesReturnMovementCost } = await import('../sales-returns/sales-returns.posting')
      const cost = await verifySalesReturnMovementCost(tx, actor, { legalEntityId: draft.legalEntityId,
        branchId: draft.branchId, salesReturnId: movement.salesReturnId }, movement.id, currency)
      if (cost !== movement.totalCostMinor) throw new RpcFault('CONFLICT')
      value = assertInventoryInt64(value + cost)
      quantity = assertInventoryInt64(quantity + delta)
    } else {
      const reason = movement.movementType === 'OPENING'
        ? 'OPENING_SOURCE_INVALID'
        : 'STOCK_MOVEMENT_UNSUPPORTED'
      throw new OperationFault('CONFLICT', reason)
    }
  }
  if (balance.lastMovementId !== movements[movements.length - 1].id ||
    balance.lastMovementEventId !== movements[movements.length - 1].eventId || quantity !== balance.onHandQuantityScaled ||
    balance.quarantinedQuantityScaled !== 0n || balance.damagedQuantityScaled !== 0n) throw new RpcFault('CONFLICT')
  checkBudget()
  if (latestInvoiceTime > effectiveTime) throw new RpcFault('CONFLICT')
  return { valueMinor: value, quantityScaled: quantity, availableQuantityScaled: balance.availableQuantityScaled,
    quantityScale: scale, currencyCode: currency, movementCount: movements.length,
    lastMovementPostedAt: movements[movements.length - 1].postedAt }
}
