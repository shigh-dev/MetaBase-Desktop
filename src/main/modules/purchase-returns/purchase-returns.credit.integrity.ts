// src/main/modules/purchase-returns/purchase-returns.credit.integrity.ts
import type { Prisma } from '../../../../generated/prisma/client'

type ReturnDocument = Prisma.PurchaseReturnGetPayload<{ include: { lines: true } }>

export async function verifyPostedPurchaseReturnStockEvidence(
  tx: Prisma.TransactionClient, document: ReturnDocument
): Promise<boolean> {
  if (document.status !== 'POSTED' || !document.postedAt ||
    document.postedLineCount !== document.lines.length ||
    document.lines.length < 1 || document.lines.length > 100 ||
    document.expectedLineCount !== document.lines.length ||
    document.sourceEventId !== document.id ||
    document.lines.some((line) => line.status !== 'POSTED' || !line.postedAt)) {
    return false
  }
  const rows = await tx.stockMovement.findMany({ where: {
    tenantId: document.tenantId, legalEntityId: document.legalEntityId,
    branchId: document.branchId, sourceType: 'PURCHASE_RETURN',
    sourceDocumentId: document.id
  }, select: { sourceLineKey: true, sourceEventId: true, movementIndex: true,
    movementType: true, purchaseReturnId: true, purchaseInvoiceId: true,
    warehouseId: true, productId: true, productVariantId: true,
    unitId: true, quantityDeltaScaled: true, baseQuantityDeltaScaled: true,
    quantityScale: true, baseQuantityScale: true, conversionNumerator: true, conversionDenominator: true, sourceAggregateVersion: true },
  take: 101 })
  if (rows.length !== document.lines.length) return false
  const movements = new Map(rows.map((row) => [row.sourceLineKey, row]))
  if (movements.size !== document.lines.length) return false
  return document.lines.every((line) => {
    const row = movements.get(line.lineKey)
    return row !== undefined && row.sourceEventId === document.id &&
      row.movementIndex === 0 && row.movementType === 'PURCHASE_RETURN_ISSUE' &&
      row.purchaseReturnId === document.id &&
      row.purchaseInvoiceId === document.originalPurchaseInvoiceId &&
      row.warehouseId === line.warehouseId && row.productId === line.productId &&
      row.productVariantId === line.productVariantId && row.unitId === line.unitId &&
      row.quantityDeltaScaled === 0n - line.returnedQuantityScaled &&
      row.baseQuantityDeltaScaled === 0n - line.returnedBaseQuantityScaled &&
      row.quantityScale === line.quantityScale &&
      row.baseQuantityScale === line.baseQuantityScale &&
      row.conversionNumerator === line.conversionNumerator && row.conversionDenominator === line.conversionDenominator &&
      row.sourceAggregateVersion === document.version
  })
}
