// src\main\modules\sales\sales.invoices.readiness.approval.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { SalesActor } from './sales.permission-definitions'

type Invoice = Prisma.SalesInvoiceGetPayload<{ include: {
  lines: true; currencyTotals: true
} }>

export async function inspectSalesInvoiceApprovalEvidence(
  tx: Prisma.TransactionClient, actor: SalesActor, invoice: Invoice
): Promise<boolean> {
  if (invoice.status !== 'APPROVED' && invoice.status !== 'POSTED') return false
  if (!invoice.approvalReference || !invoice.approvedAt ||
    !invoice.approvedById || !invoice.createdById ||
    invoice.approvedById === invoice.createdById) return false
  const requests = await tx.approvalRequest.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
    branchId: invoice.branchId, resourceType: 'SALES_INVOICE',
    resourceId: invoice.id, status: 'APPLIED', source: 'WORKFLOW',
    category: 'SALE', executionMode: 'ONLINE_REQUIRED',
    actionCode: 'sales.invoices.approve',
    requiresOnlineVerification: true,
    requiresSeparationOfDuties: true, allowRequesterApproval: false,
    resultDocumentType: 'SALES_INVOICE', resultDocumentId: invoice.id
  }, take: 2 })
  if (requests.length !== 1) return false
  const request = requests[0]
  return !!request.appliedAt && !!request.approvedAt &&
    request.approvedAt <= request.appliedAt &&
    !!request.appliedByMembershipId && !!request.resourceFingerprint &&
    request.resourceVersion !== null &&
    request.resourceVersion <= invoice.version &&
    request.resultDocumentVersion === invoice.version &&
    request.verifiedRejectionCount === 0 &&
    request.verifiedApprovalCount >= request.minimumApproverCount &&
    request.minimumApproverCount > 0 &&
    (request.finalApprovalReference ?? request.requestKey) ===
      invoice.approvalReference
}
