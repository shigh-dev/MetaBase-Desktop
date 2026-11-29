// src/main/modules/purchase-returns/purchase-returns.integrity.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { PurchaseReturnIntegrityIssue, PurchaseReturnIntegrityRequest,
  PurchaseReturnIntegrityResult } from '../../../shared/contracts/purchase-return-integrity'
import { isPurchaseReturnIntegrityRequest } from '../../../shared/contracts/purchase-return-integrity'
import { authorizePurchaseReturnOperation, PURCHASE_RETURN_PERMISSIONS } from
  './purchase-returns.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { verifyPurchaseSupplier, verifyPurchaseOrderScope } from
  '../purchasing/purchasing.orders.eligibility'
import { inspectPurchaseReturnSourceEvidence } from './purchase-returns.integrity.source'
import { inspectPurchaseReturnStockEvidence, isPurchaseReturnDocumentStateValid } from
  './purchase-returns.integrity.stock'
import { verifyPurchaseInvoiceJournal } from '../purchasing/purchasing.invoices.integrity'
import { findReturnCreditJournals, verifyReturnCreditSource, verifyReturnCreditJournal } from './purchase-returns.credit.ledger'
import { inspectPurchaseReturnAuditEvidence } from './purchase-returns.integrity.audit'

async function mayReadSensitiveSupplier(context: RpcContext): Promise<boolean> {
  try {
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

export const purchaseReturnIntegrityService = {
  async check(context: RpcContext, input: PurchaseReturnIntegrityRequest):
    Promise<PurchaseReturnIntegrityResult> {
    if (!isPurchaseReturnIntegrityRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchaseReturnOperation(context,
      PURCHASE_RETURN_PERMISSIONS.INTEGRITY_VIEW, input.legalEntityId, input.branchId)
    const reader = await authorizePurchaseReturnOperation(context,
      PURCHASE_RETURN_PERMISSIONS.VIEW, input.legalEntityId, input.branchId)
    if (actor.tenantId !== reader.tenantId || actor.userId !== reader.userId ||
      actor.membershipId !== reader.membershipId) throw new RpcFault('ACCESS_DENIED')
    const sensitiveRead = await mayReadSensitiveSupplier(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx) => {
        await verifyPurchaseOrderScope(tx, actor, input.legalEntityId, input.branchId)
        const document = await tx.purchaseReturn.findFirst({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, id: input.returnId
        }, include: { lines: true } })
        if (!document) throw new RpcFault('INVALID_REQUEST')
        await verifyPurchaseSupplier(tx, actor, document.supplierPartyId, sensitiveRead)
        const documentStateValid = isPurchaseReturnDocumentStateValid(document)
        const source = await inspectPurchaseReturnSourceEvidence(tx, document)
        const stockEvidenceValid = await inspectPurchaseReturnStockEvidence(tx, document)
        const audit = await inspectPurchaseReturnAuditEvidence(tx, document)
        const issues: PurchaseReturnIntegrityIssue[] = []
        if (!documentStateValid) issues.push('DOCUMENT_STATE_INVALID')
        if (!source.sourceInvoiceValid) issues.push('SOURCE_INVOICE_INVALID')
        if (!source.sourceLinesValid) issues.push('SOURCE_LINES_MISMATCH')
        if (!source.withinOriginalQuantities) issues.push('RETURN_QUANTITY_EXCEEDED')
        if (!source.currencyTotalsValid) issues.push('RETURN_TOTALS_MISMATCH')
        if (!stockEvidenceValid) issues.push('STOCK_EVIDENCE_MISMATCH')
        if (!audit.auditEvidencePresent) issues.push('AUDIT_EVIDENCE_MISSING')
        if (!audit.auditUnique) issues.push('AUDIT_EVIDENCE_DUPLICATE')
        if (!audit.auditChainLinksConsistent) issues.push('AUDIT_CHAIN_LINK_MISMATCH')
        let financialCreditStatus: PurchaseReturnIntegrityResult['financialCreditStatus'] = document.status==='POSTED'?'PENDING':'NOT_POSTED'
        const credits=await findReturnCreditJournals(tx,document)
        if(credits.length){
          const invoice=await tx.purchaseInvoice.findFirst({where:{tenantId:actor.tenantId,legalEntityId:document.legalEntityId,branchId:document.branchId,id:document.originalPurchaseInvoiceId},include:{lines:true}})
          const original=invoice&&await verifyPurchaseInvoiceJournal(tx,actor,invoice)?await tx.journalEntry.findFirst({where:{tenantId:actor.tenantId,legalEntityId:document.legalEntityId,branchId:document.branchId,purchaseInvoiceId:invoice.id},include:{lines:true}}):null
          const verified=credits.length===1&&!!original&&await verifyReturnCreditSource(tx,document)&&await verifyReturnCreditJournal(tx,document,original,credits[0])
          financialCreditStatus=verified?'VERIFIED':'INVALID'
          if(!verified)issues.push('FINANCIAL_CREDIT_INVALID')
        }
        return { returnId: document.id, version: document.version, status: document.status,
          originalPurchaseInvoiceId: document.originalPurchaseInvoiceId,
          documentStateValid, sourceInvoiceValid: source.sourceInvoiceValid,
          sourceLinesValid: source.sourceLinesValid,
          withinOriginalQuantities: source.withinOriginalQuantities,
          currencyTotalsValid: source.currencyTotalsValid, stockEvidenceValid,
          auditEvidencePresent: audit.auditEvidencePresent,
          auditChainLinksConsistent: audit.auditChainLinksConsistent,
          integrityPassed: issues.length === 0, issues,
          financialPostingEnabled: false as const, financialCreditStatus, checkedAt: new Date().toISOString() }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) {
      if (error instanceof RpcFault) throw error
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (['P2002', 'P2034'].includes(error.code)) throw new RpcFault('CONFLICT')
        if (['P2003', 'P2025'].includes(error.code)) throw new RpcFault('INVALID_REQUEST')
      }
      throw error
    }
  }
}
