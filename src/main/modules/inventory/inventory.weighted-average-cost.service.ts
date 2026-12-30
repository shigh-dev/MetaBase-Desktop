// src/main/modules/inventory/inventory.weighted-average-cost.service.ts
import { OperationFault } from '../../platform/ipc/operation-fault'
import { verifyOpeningMovementCost, verifyOpeningReversalCost } from './inventory.opening.valuation'
import { createHash } from 'node:crypto'
import { isInventoryRecord } from '../../../shared/contracts/inventory-validation'
import type { Prisma, StockMovement } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { balanceIdentityWhere, rescaleStockQuantity, assertInventoryInt64 } from './inventory.balances.projection'
import { deriveStockBalanceKey } from '../../../shared/contracts/stock-balances'
import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'
import { journalPurchaseFx, purchaseLineBaseCost } from '../purchasing/purchasing.exchange-rate.service'
import { inspectPurchaseInvoiceIntegrity, findVerifiedPurchaseInvoiceJournal } from '../purchasing/purchasing.invoices.integrity'
import type { SalesActor } from '../sales/sales.permission-definitions'

import { allocateWeightedAverageIssueCost } from './inventory.adjustment.valuation'
export { allocateWeightedAverageIssueCost } from './inventory.adjustment.valuation'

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

type Replay = { issues: Map<string, bigint>; depth: number }
const newReplay = (): Replay => ({ issues: new Map(), depth: 0 })

function checkTransferCost(row: StockMovement, expected: bigint, currency: string) {
  if (row.totalCostMinor === null && row.costCurrencyCode === null && row.valuationMethodSnapshot === null &&
      row.unitCostScaled === null && row.unitCostScale === null) return // legacy transfer
  if (row.totalCostMinor !== expected || row.costCurrencyCode !== currency ||
      row.valuationMethodSnapshot !== 'WEIGHTED_AVERAGE') throw new RpcFault('CONFLICT')
}

async function verifyShipment(tx: Prisma.TransactionClient, row: StockMovement) {
  const shipment = await tx.stockTransferShipment.findFirst({ where: {
    tenantId: row.tenantId, legalEntityId: row.legalEntityId, branchId: row.branchId,
    warehouseId: row.warehouseId, stockTransferId: row.stockTransferId ?? '',
    eventId: row.sourceEventId, shipmentLineKey: row.sourceLineKey,
    sourceStockMovementId: row.id, sourceStockMovementEventId: row.eventId,
    status: { in: ['POSTED', 'IN_TRANSIT', 'DELIVERED'] }
  }, include: { transferLine: true } })
  if (!shipment || row.sourceDocumentId !== row.stockTransferId ||
      shipment.transferLine.productId !== row.productId || shipment.transferLine.productVariantId !== row.productVariantId ||
      shipment.transferLine.unitId !== row.unitId || shipment.quantityScaled !== -row.quantityDeltaScaled ||
      shipment.baseQuantityScaled !== -row.baseQuantityDeltaScaled || shipment.quantityScale !== row.quantityScale ||
      shipment.baseQuantityScale !== row.baseQuantityScale) throw new RpcFault('CONFLICT')
  return shipment
}

// Receipt value is allocated from its exact shipped quantity, not today's price.
// Cumulative allocation ensures even partial receipts conserve every minor unit.
export async function transferReceiptValue(tx: Prisma.TransactionClient, actor: SalesActor,
  draft: StockCostIdentity & { sourceEventId: string; sourceDocumentId: string; sourceLineKey: string; quantityDeltaScaled: string; quantityScale: number },
  currency: string, checkBudget: () => void = () => {}, replay = newReplay(), current?: StockMovement): Promise<bigint> {
  const receipt = await tx.stockTransferReceipt.findFirst({ where: {
    tenantId: draft.tenantId, legalEntityId: draft.legalEntityId, branchId: draft.branchId,
    warehouseId: draft.warehouseId, stockTransferId: draft.sourceDocumentId, eventId: draft.sourceEventId,
    receiptLineKey: draft.sourceLineKey, status: 'POSTED', condition: 'GOOD'
  } })
  if (!receipt || receipt.acceptedQuantityScaled !== BigInt(draft.quantityDeltaScaled) ||
      receipt.quantityScale !== draft.quantityScale || (current && (receipt.destinationStockMovementId !== current.id ||
      receipt.destinationStockMovementEventId !== current.eventId)) ||
      (!current && receipt.destinationStockMovementId !== null)) throw new RpcFault('CONFLICT')
  const shipment = await tx.stockTransferShipment.findFirst({ where: { tenantId: draft.tenantId, legalEntityId: draft.legalEntityId, id: receipt.sourceShipmentId, stockTransferId: receipt.stockTransferId } })
  if (!shipment || !shipment.sourceStockMovementId || receipt.sourceShipmentEventId !== shipment.eventId ||
      receipt.stockTransferLineId !== shipment.stockTransferLineId || receipt.stockTransferId !== shipment.stockTransferId)
    throw new RpcFault('CONFLICT')
  const issue = await tx.stockMovement.findFirst({ where: { tenantId: draft.tenantId, legalEntityId: draft.legalEntityId,
    id: shipment.sourceStockMovementId, movementType: 'TRANSFER_ISSUE', sourceType: 'STOCK_TRANSFER',
    productId: draft.productId, productVariantId: draft.productVariantId, unitId: draft.unitId } })
  if (!issue || issue.postedAt.getTime() > Date.parse(draft.effectiveAt)) throw new RpcFault('CONFLICT')
  await verifyShipment(tx, issue)
  let cost = replay.issues.get(issue.id)
  if (cost === undefined) {
    if (replay.depth >= 64) throw new RpcFault('CONFLICT')
    const source = await readVerifiedWeightedAverageStock(tx, actor, {
      ...issue, conversionNumerator: '1', conversionDenominator: '1', effectiveAt: issue.postedAt.toISOString()
    }, checkBudget, { ...replay, depth: replay.depth + 1 }, issue)
    cost = source.issueCost
    if (cost === undefined || source.currencyCode !== currency) throw new RpcFault('CONFLICT')
    replay.issues.set(issue.id, cost)
  }
  checkTransferCost(issue, cost, currency)
  const receipts = await tx.stockTransferReceipt.findMany({ where: { tenantId: draft.tenantId,
    stockTransferId: receipt.stockTransferId, sourceShipmentId: shipment.id, status: 'POSTED' } })
  let prior = 0n
  for (const item of receipts) {
    if (item.id === receipt.id) continue
    if (!item.destinationStockMovementId) throw new RpcFault('CONFLICT')
    const movement = await tx.stockMovement.findFirst({ where: { tenantId: draft.tenantId, id: item.destinationStockMovementId,
      legalEntityId: draft.legalEntityId, stockTransferId: receipt.stockTransferId, movementType: 'TRANSFER_RECEIPT',
      sourceType: 'STOCK_TRANSFER', sourceEventId: item.eventId, sourceLineKey: item.receiptLineKey,
      eventId: item.destinationStockMovementEventId ?? '', quantityDeltaScaled: item.acceptedQuantityScaled,
      quantityScale: item.quantityScale } })
    if (!movement) throw new RpcFault('CONFLICT')
    if (!current || movement.postedAt < current.postedAt ||
        (movement.postedAt.getTime() === current.postedAt.getTime() && movement.id < current.id))
      prior += rescaleStockQuantity(item.acceptedQuantityScaled, item.quantityScale, shipment.quantityScale)
  }
  const accepted = rescaleStockQuantity(receipt.acceptedQuantityScaled, receipt.quantityScale, shipment.quantityScale)
  const total = shipment.quantityScaled
  if (accepted <= 0n || prior < 0n || prior + accepted > total) throw new RpcFault('CONFLICT')
  const allocated = allocateWeightedAverageIssueCost(cost, total, prior + accepted) -
    (prior === 0n ? 0n : allocateWeightedAverageIssueCost(cost, total, prior))
  if (current) checkTransferCost(current, allocated, currency)
  return allocated
}

export async function readVerifiedWeightedAverageStock(tx: Prisma.TransactionClient, actor: SalesActor,
  draft: StockCostIdentity, checkBudget: () => void = () => {}, replay = newReplay(), through?: StockMovement): Promise<VerifiedWeightedAverageStock & { issueCost?: bigint }> {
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
    balance.sourceMovementCount < 1n || balance.sourceMovementCount > 100000n) throw new RpcFault('CONFLICT')
  const movements = await tx.stockMovement.findMany({ where: { ...scope, warehouseId: draft.warehouseId,
    productId: draft.productId, productVariantId: draft.productVariantId,
    ...(through ? { OR: [{ postedAt: { lt: through.postedAt } }, { postedAt: through.postedAt, id: { lte: through.id } }] } : {}) },
    orderBy: [{ postedAt: 'asc' }, { id: 'asc' }], take: Number(balance.sourceMovementCount) + 1 })
  checkBudget()
  if (!movements.length || (through ? movements[movements.length - 1].id !== through.id : balance.sourceMovementCount !== BigInt(movements.length))) throw new RpcFault('CONFLICT')
  const currency = settings.functionalCurrencyCode
  let quantity = 0n, value = 0n, lastTime = -1, latestInvoiceTime = -1
  const scale = balance.quantityScale
  let issueCost: bigint | undefined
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
  // Only fully linked, unconsumed owner contributions can be unwound.
  // Never subtract a historical purchase or sale as an opening correction.
  const reversalByOpening = new Map<string, (typeof movements)[number]>()
  for (const row of movements) {
    if (row.movementType !== 'REVERSAL'||row.sourceType==='OTHER') continue
    if (!row.reversesMovementId || reversalByOpening.has(row.reversesMovementId)) throw new RpcFault('CONFLICT')
    reversalByOpening.set(row.reversesMovementId, row)
  }
  const pendingReversals = new Map<string, { quantity: bigint; value: bigint }>()
  let reversing = false
  const returnReplay:{previous:{documentId:string;recognizedAt:number}|null}={previous:null}
  for (const movement of movements) {
    const previousReturn=returnReplay.previous
    returnReplay.previous=null
    checkBudget()
    const timestamp = movement.postedAt.getTime()
    if (timestamp <= lastTime || movement.unitId !== draft.unitId || movement.storageLocationId !== null ||
      movement.storageBinId !== null || movement.lotId !== null || movement.serialNumberId !== null ||
      (movement.reversesMovementId !== null && movement.movementType !== 'REVERSAL') || movement.conversionNumerator !== 1n || movement.conversionDenominator !== 1n ||
      (movement.movementType === 'PURCHASE_RECEIPT'
        ? movement.occurredAt.getTime() > movement.effectiveAt.getTime()
        : movement.effectiveAt.getTime() !== movement.occurredAt.getTime()) ||
      movement.effectiveAt.getTime() > timestamp || timestamp > effectiveTime) throw new RpcFault('CONFLICT')
    lastTime = timestamp
    const delta = rescaleStockQuantity(movement.quantityDeltaScaled, movement.quantityScale, scale)
    if (delta !== rescaleStockQuantity(movement.baseQuantityDeltaScaled, movement.baseQuantityScale, scale)) throw new RpcFault('CONFLICT')
    if (pendingReversals.size && movement.movementType !== 'REVERSAL' &&
      (reversing || movement.movementType !== 'OPENING')) throw new RpcFault('CONFLICT')
    if (movement.movementType === 'OPENING' && delta > 0n) {
      const reversal = reversalByOpening.get(movement.id)
      const position = {
        quantityBefore: rescaleStockQuantity(quantity, scale, movement.quantityScale),
        valueBefore: value,
        subsequent: movement !== movements[0]
      }
      if ((!reversal && pendingReversals.size > 0) ||
        (reversal && pendingReversals.size === 0 && (quantity !== 0n || value !== 0n)))
        throw new RpcFault('CONFLICT')
      const cost = reversal
        ? await verifyOpeningReversalCost(tx, movement, reversal, currency, effectiveTime, position)
        : await verifyOpeningMovementCost(tx, movement, currency, effectiveTime, false, position)
      if (reversal) pendingReversals.set(reversal.id, { quantity: delta, value: cost })
      value = assertInventoryInt64(value + cost)
      quantity = assertInventoryInt64(quantity + delta)
    } else if(movement.movementType==='REVERSAL'&&movement.sourceType==='OTHER'){
      if(pendingReversals.size||latestInvoiceTime>timestamp)throw new RpcFault('CONFLICT')
      const cost=await (await import('../trade-returns/trade-returns.correction.integrity')).readPaperCorrectionMovement(tx,movement,currency)
      // Correction is allowed only directly after the immutable original movement.
      const original=movements[movements.indexOf(movement)-1]
      if(!original||original.id!==movement.reversesMovementId||delta!==-rescaleStockQuantity(original.quantityDeltaScaled,original.quantityScale,scale))throw new RpcFault('CONFLICT')
      quantity=assertInventoryInt64(quantity+delta);value=assertInventoryInt64(value+(delta>0n?cost:-cost))
      if(quantity<0n||value<0n)throw new RpcFault('CONFLICT')
    } else if (movement.movementType === 'REVERSAL') {
      const original = pendingReversals.get(movement.id)
      if (!original || delta !== -original.quantity || movement.totalCostMinor !== original.value ||
        quantity < original.quantity || value < original.value) throw new RpcFault('CONFLICT')
      quantity -= original.quantity
      value -= original.value
      pendingReversals.delete(movement.id)
      reversing = pendingReversals.size > 0
      if (!reversing && (quantity !== 0n || value !== 0n)) throw new RpcFault('CONFLICT')
    } else if (movement.movementType === 'PURCHASE_RECEIPT' && movement.sourceType === 'GOODS_RECEIPT' && delta > 0n &&
      movement.goodsReceiptId && movement.sourceDocumentId === movement.goodsReceiptId && movement.sourceEventId === movement.goodsReceiptId) {
      const receipts = await tx.goodsReceiptLine.findMany({ where: { ...scope, goodsReceiptId: movement.goodsReceiptId,
        lineKey: movement.sourceLineKey, warehouseId: draft.warehouseId }, select: { id: true }, take: 2 })
      if (receipts.length !== 1) throw new RpcFault('CONFLICT')
      const invoices = await tx.purchaseInvoice.findMany({ where: { ...scope, status: 'POSTED', source: 'GOODS_RECEIPT',
        OR: [{ sourceEventId: movement.goodsReceiptId }, { lines: { some: { goodsReceiptId: movement.goodsReceiptId } } }] }, include: { lines: true }, take: 2 })
      if (invoices.length !== 1) throw new RpcFault('CONFLICT')
      const invoice = invoices[0]
      const integrity = await inspectPurchaseInvoiceIntegrity(tx, actor, invoice)
      const lines = invoice.lines.filter(line => line.goodsReceiptLineId === receipts[0].id)
      if (!integrity.valid || !integrity.payablesPosted || !invoice.postedAt || invoice.postedAt.getTime() > effectiveTime ||
        lines.length !== 1) throw new RpcFault('CONFLICT')
      const line = lines[0]
      if (line.unitId !== movement.unitId || line.productId !== movement.productId ||
        line.productVariantId !== movement.productVariantId || line.invoicedQuantityScaled !== movement.quantityDeltaScaled ||
        line.quantityScale !== movement.quantityScale || line.taxMinor < 0n ||
        line.lineTotalMinor < line.taxMinor || line.grossAmountMinor < 0n || line.discountMinor < 0n ||
        line.discountMinor > line.grossAmountMinor || line.taxableAmountMinor !== line.lineTotalMinor - line.taxMinor) throw new RpcFault('CONFLICT')
      latestInvoiceTime = Math.max(latestInvoiceTime, invoice.postedAt.getTime())
      const journal = await findVerifiedPurchaseInvoiceJournal(tx, actor, invoice)
      const payable = journal?.lines.find(l=>l.lineKey==='PAYABLE')
      const fx = journal && payable ? journalPurchaseFx(payable,journal.baseCurrencyCode) : null
      if(!fx||!payable||fx.baseCurrencyCode!==currency||payable.currencyCode!==line.currencyCode)throw new RpcFault('CONFLICT')
      const cost = purchaseLineBaseCost(invoice.lines,line.id,fx)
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
    } else if (movement.movementType === 'TRANSFER_ISSUE' && movement.sourceType === 'STOCK_TRANSFER' && delta < 0n) {
      if (latestInvoiceTime > timestamp) throw new RpcFault('CONFLICT')
      await verifyShipment(tx, movement)
      const cost = allocateWeightedAverageIssueCost(value, quantity, -delta)
      checkTransferCost(movement, cost, currency)
      replay.issues.set(movement.id, cost)
      if (through?.id === movement.id) issueCost = cost
      quantity += delta
      value -= cost
    } else if (movement.movementType === 'TRANSFER_RECEIPT' && movement.sourceType === 'STOCK_TRANSFER' && delta > 0n) {
      const cost = await transferReceiptValue(tx, actor, { ...movement,
        conversionNumerator: '1', conversionDenominator: '1', effectiveAt: movement.postedAt.toISOString(),
        quantityDeltaScaled: movement.quantityDeltaScaled.toString() }, currency, checkBudget, replay, movement)
      value = assertInventoryInt64(value + cost)
      quantity = assertInventoryInt64(quantity + delta)
    } else if (movement.sourceType==='OTHER'&&(movement.movementType==='SALES_RETURN_RECEIPT'||movement.movementType==='PURCHASE_RETURN_ISSUE')) {
      const {readPaperMovementValue}=await import('../trade-returns/trade-returns.integrity')
      if(latestInvoiceTime>timestamp)throw new RpcFault('CONFLICT')
      const cost=await readPaperMovementValue(tx,movement,currency)
      if(delta>0n&&movement.movementType==='SALES_RETURN_RECEIPT'){value=assertInventoryInt64(value+cost);quantity=assertInventoryInt64(quantity+delta)}
      else if(delta<0n&&movement.movementType==='PURCHASE_RETURN_ISSUE'&&allocateWeightedAverageIssueCost(value,quantity,-delta)===cost){quantity+=delta;value-=cost}
      else throw new RpcFault('CONFLICT')
    } else if (movement.movementType === 'PURCHASE_RETURN_ISSUE' && delta < 0n) {
      // Several consecutive issues for the SAME valued return can precede their
      // shared, atomically posted journal. Do not relax ordering for any other document.
      const continuing=movement.totalCostMinor!==null&&movement.purchaseReturnId!==null&&
        previousReturn!==null&&previousReturn.documentId===movement.purchaseReturnId&&
        previousReturn.recognizedAt===latestInvoiceTime
      if (latestInvoiceTime > timestamp && !continuing) throw new RpcFault('CONFLICT')
      const { readVerifiedPurchaseReturnValue } = await import('../purchase-returns/purchase-returns.credit.ledger')
      const evidence = await readVerifiedPurchaseReturnValue(tx, actor, movement, currency)
      const cost = allocateWeightedAverageIssueCost(value, quantity, -delta)
      const recognizedAt=evidence.recognizedAt.getTime()
      if (evidence.cost !== cost || recognizedAt > effectiveTime || (movement.totalCostMinor!==null&&recognizedAt<timestamp) ||
        (continuing&&recognizedAt!==previousReturn?.recognizedAt) ||
        (movement.totalCostMinor !== null && (movement.totalCostMinor !== cost ||
          movement.costCurrencyCode !== currency || movement.valuationMethodSnapshot !== 'WEIGHTED_AVERAGE'))) {
        throw new RpcFault('CONFLICT')
      }
      if(movement.totalCostMinor!==null&&movement.purchaseReturnId!==null)
        returnReplay.previous={documentId:movement.purchaseReturnId,recognizedAt}
      latestInvoiceTime = Math.max(latestInvoiceTime, recognizedAt)
      value -= cost
      quantity += delta
    } else if (movement.movementType === 'COUNT_LOSS' && movement.sourceType === 'STOCK_COUNT' && delta < 0n) {
      if (latestInvoiceTime > timestamp) throw new RpcFault('CONFLICT')
      const cost = allocateWeightedAverageIssueCost(value, quantity, -delta)
      const { verifyOwnerReduction } = await import('./inventory.opening.valuation')
      await verifyOwnerReduction(tx, movement, currency, cost, rescaleStockQuantity(quantity, scale, movement.quantityScale))
      value -= cost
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
  if (quantity < 0n || value < 0n || (quantity === 0n && value !== 0n) ||
    pendingReversals.size || (!through && (balance.lastMovementId !== movements[movements.length - 1].id ||
    balance.lastMovementEventId !== movements[movements.length - 1].eventId || quantity !== balance.onHandQuantityScaled ||
    balance.quarantinedQuantityScaled !== 0n || balance.damagedQuantityScaled !== 0n))) throw new RpcFault('CONFLICT')
  checkBudget()
  if (latestInvoiceTime > effectiveTime) throw new RpcFault('CONFLICT')
  return { issueCost, valueMinor: value, quantityScaled: quantity, availableQuantityScaled: balance.availableQuantityScaled,
    quantityScale: scale, currencyCode: currency, movementCount: movements.length,
    lastMovementPostedAt: movements[movements.length - 1].postedAt }
}
