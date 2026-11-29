// src/main/modules/purchase-returns/purchase-returns.integrity.audit.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { PurchaseReturnIntegrityDocument } from './purchase-returns.integrity.source'

export interface PurchaseReturnAuditEvidence {
  readonly auditEvidencePresent: boolean
  readonly auditUnique: boolean
  readonly auditChainLinksConsistent: boolean
}

export async function inspectPurchaseReturnAuditEvidence(
  tx: Prisma.TransactionClient, document: PurchaseReturnIntegrityDocument
): Promise<PurchaseReturnAuditEvidence> {
  const entries = await tx.auditEvent.findMany({ where: {
    tenantId: document.tenantId, legalEntityId: document.legalEntityId,
    branchId: document.branchId, resourceType: 'PURCHASE_RETURN',
    resourceId: document.id,
    actionCode: { in: [
      'PURCHASE_RETURN_CREATE_DRAFT', 'PURCHASE_RETURN_REPLACE_DRAFT',
      'PURCHASE_RETURN_SUBMIT', 'PURCHASE_RETURN_APPLY_APPROVAL',
      'PURCHASE_RETURN_CANCEL_DRAFT', 'PURCHASE_RETURN_POST_STOCK', 'PURCHASE_RETURN_CONFIRM_LOCAL'
    ] }
  }, select: { actionCode: true, resourceVersionAfter: true,
    chainKey: true, chainSequence: true, previousEventHash: true,
    eventHash: true, originNodeKey: true, tenantId: true }, take: 501 })
  const createEvents = entries.filter((row) => row.actionCode === 'PURCHASE_RETURN_CREATE_DRAFT')
  const stockEvents = entries.filter((row) => row.actionCode === 'PURCHASE_RETURN_POST_STOCK')
  const auditUnique = entries.length < 501 && createEvents.length === 1 &&
    stockEvents.length <= 1 &&
    new Set(entries.map((row) => `${row.chainKey}:${row.chainSequence.toString()}`)).size === entries.length
  const auditEvidencePresent = createEvents.length === 1 &&
    (document.status === 'POSTED' ? stockEvents.length === 1 &&
      stockEvents[0].resourceVersionAfter === document.version : stockEvents.length === 0)
  let auditChainLinksConsistent = true
  for (const row of entries) {
    if (row.tenantId !== document.tenantId || !row.chainKey || !row.originNodeKey ||
      !/^[a-f0-9]{64}$/.test(row.eventHash) || row.chainSequence <= 0n) {
      auditChainLinksConsistent = false
      break
    }
    if (row.chainSequence === 1n) {
      if (row.previousEventHash !== null) { auditChainLinksConsistent = false; break }
    } else {
      const previous = await tx.auditEvent.findFirst({ where: {
        tenantId: document.tenantId, chainKey: row.chainKey,
        chainSequence: row.chainSequence - 1n
      }, select: { eventHash: true } })
      if (!previous || previous.eventHash !== row.previousEventHash) {
        auditChainLinksConsistent = false
        break
      }
    }
  }
  return { auditEvidencePresent, auditUnique, auditChainLinksConsistent }
}
