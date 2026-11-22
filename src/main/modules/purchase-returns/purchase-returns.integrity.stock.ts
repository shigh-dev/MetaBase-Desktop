// src\main\modules\purchase-returns\purchase-returns.integrity.stock.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { PurchaseReturnIntegrityDocument } from './purchase-returns.integrity.source'
import { verifyPostedPurchaseReturnStockEvidence } from './purchase-returns.credit.integrity'

export function isPurchaseReturnDocumentStateValid(document: PurchaseReturnIntegrityDocument): boolean {
  if (document.expectedLineCount < 1 || document.expectedLineCount > 100 ||
    document.expectedLineCount !== document.lines.length || document.version < 1) return false
  if (document.status === 'POSTED') return document.postedAt !== null &&
    document.postedLineCount === document.expectedLineCount &&
    document.lines.every((line) => line.status === 'POSTED' && line.postedAt !== null)
  if (document.status === 'CANCELLED') return document.cancelledAt !== null &&
    document.postedLineCount === 0 && document.lines.every((line) => line.postedAt === null)
  if (document.status === 'VOIDED') return false
  return ['DRAFT', 'PENDING_APPROVAL', 'APPROVED'].includes(document.status) &&
    document.postedLineCount === 0 && document.postedAt === null &&
    document.lines.every((line) => line.postedAt === null &&
      line.status === (document.status === 'APPROVED' ? 'APPROVED' : 'DRAFT'))
}

export async function inspectPurchaseReturnStockEvidence(
  tx: Prisma.TransactionClient, document: PurchaseReturnIntegrityDocument
): Promise<boolean> {
  if (document.status === 'POSTED') return verifyPostedPurchaseReturnStockEvidence(tx, document)
  const count = await tx.stockMovement.count({ where: {
    tenantId: document.tenantId, legalEntityId: document.legalEntityId,
    branchId: document.branchId, sourceType: 'PURCHASE_RETURN',
    sourceDocumentId: document.id
  } })
  return count === 0
}
