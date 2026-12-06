// src/main/modules/purchasing/purchasing.receipts.data.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { isPurchaseCurrency } from '../../../shared/contracts/purchasing-validation'
import type { GoodsReceiptDraftRecord, GoodsReceiptDraftSummary,
  GoodsReceiptDraftLineRecord } from '../../../shared/contracts/goods-receipt-drafts'

export const goodsReceiptSummarySelect = {
  id: true, receiptCode: true, legalEntityId: true, branchId: true,
  warehouseId: true, purchaseOrderId: true, status: true,
  expectedLineCount: true, version: true, createdAt: true, updatedAt: true
} as const satisfies Prisma.GoodsReceiptSelect

type ReceiptSummaryRow = Prisma.GoodsReceiptGetPayload<{
  select: typeof goodsReceiptSummarySelect
}>
type ReceiptRow = Prisma.GoodsReceiptGetPayload<{ include: { lines: true } }>

export function goodsReceiptDraftSummary(row: ReceiptSummaryRow): GoodsReceiptDraftSummary {
  if (row.purchaseOrderId === null) throw new RpcFault('CONFLICT')
  return { id: row.id, receiptCode: row.receiptCode,
    legalEntityId: row.legalEntityId, branchId: row.branchId,
    warehouseId: row.warehouseId, purchaseOrderId: row.purchaseOrderId,
    status: row.status, expectedLineCount: row.expectedLineCount,
    version: row.version, createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString() }
}

export function goodsReceiptDraftRecord(row: ReceiptRow): GoodsReceiptDraftRecord {
  if (row.source !== 'PURCHASE_ORDER' || row.lines.length !== row.expectedLineCount ||
    !row.purchaseOrderId || row.lines.some((line) =>
      line.purchaseOrderId !== row.purchaseOrderId || !line.purchaseOrderLineId ||
      line.physicallyReceivedQuantityScaled <= 0n ||
      (row.status === 'DRAFT' && (line.status !== 'DRAFT' ||
        line.acceptedQuantityScaled !== 0n || line.rejectedQuantityScaled !== 0n ||
        line.damagedQuantityScaled !== 0n || line.quarantinedQuantityScaled !== 0n)) ||
      (row.status !== 'DRAFT' && (
        line.acceptedQuantityScaled < 0n || line.rejectedQuantityScaled < 0n ||
        line.damagedQuantityScaled < 0n || line.quarantinedQuantityScaled < 0n ||
        line.acceptedQuantityScaled + line.rejectedQuantityScaled +
        line.damagedQuantityScaled + line.quarantinedQuantityScaled >
        line.physicallyReceivedQuantityScaled)))) {
    throw new RpcFault('CONFLICT')
  }
  const lines = [...row.lines]
    .sort((a, b) => a.lineNumber - b.lineNumber).map((line) => {
      if (!isPurchaseCurrency(line.currencyCode) || !line.purchaseOrderLineId) {
        throw new RpcFault('CONFLICT')
      }
      return { id: line.id, lineKey: line.lineKey,
        productCode: line.productCodeSnapshot, productName: line.productNameSnapshot,
        variantName: line.variantNameSnapshot, unitCode: line.unitCodeSnapshot, unitName: line.unitNameSnapshot,
        purchaseOrderLineId: line.purchaseOrderLineId, productId: line.productId,
        productVariantId: line.productVariantId, unitId: line.unitId,
        currencyCode: line.currencyCode,
        physicallyReceivedQuantityScaled: line.physicallyReceivedQuantityScaled.toString(),
        physicallyReceivedBaseQuantityScaled: line.physicallyReceivedBaseQuantityScaled.toString(),
        quantityScale: line.quantityScale, baseQuantityScale: line.baseQuantityScale,
        status: line.status, version: line.version } satisfies GoodsReceiptDraftLineRecord & {
        productCode: string | null; productName: string | null; variantName: string | null;
        unitCode: string | null; unitName: string | null
      }
    })
  return { ...goodsReceiptDraftSummary(row), lines }
}
