// src\main\modules\sales\sales.orders.lifecycle.approval.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { SalesActor } from './sales.permission-definitions'

type Tx = Prisma.TransactionClient

export async function salesOrderApprovalEvidence(
  tx: Tx, actor: SalesActor,
  order: { id: string; legalEntityId: string; branchId: string; status: string;
    version: number; requestedById: string | null; approvalReference: string | null }
): Promise<{ kind: 'NONE' | 'ACTIVE' | 'APPROVED' | 'APPLIED'; hasActive: boolean }> {
  const requests = await tx.approvalRequest.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: order.legalEntityId,
    branchId: order.branchId, resourceType: 'SALES_ORDER', resourceId: order.id
  }, select: { id: true, status: true, category: true, source: true,
    actionCode: true, executionMode: true, resourceVersion: true,
    requiresOnlineVerification: true, allowRequesterApproval: true,
    requestedByMembershipId: true, finalApprovalReference: true,
    requestKey: true, appliedAt: true, appliedByMembershipId: true,
    resultDocumentType: true, resultDocumentId: true,
    resultDocumentVersion: true }, take: 101 })
  if (requests.length > 100) throw new RpcFault('CONFLICT')
  const active = requests.filter((request) =>
    ['DRAFT', 'SUBMITTED', 'IN_REVIEW', 'APPROVED', 'APPLIED'].includes(request.status))
  if (active.length > 1) throw new RpcFault('CONFLICT')
  const current = active[0]
  if (!current) return { kind: 'NONE', hasActive: false }
  if (current.category !== 'SALE' || current.source !== 'WORKFLOW' ||
    current.executionMode !== 'ONLINE_REQUIRED' ||
    !current.requiresOnlineVerification || current.allowRequesterApproval ||
    current.actionCode !== 'sales.orders.approve' ||
    (current.status === 'APPLIED' && (
      !current.appliedAt || !current.appliedByMembershipId ||
      current.resultDocumentType !== 'SALES_ORDER' ||
      current.resultDocumentId !== order.id ||
      (current.resultDocumentVersion === null ||
        current.resultDocumentVersion > order.version) ||
      (current.finalApprovalReference ?? current.requestKey) !== order.approvalReference
    ))) throw new RpcFault('CONFLICT')
  if (current.status === 'APPLIED') return { kind: 'APPLIED', hasActive: true }
  if (current.status === 'APPROVED') return { kind: 'APPROVED', hasActive: true }
  return { kind: 'ACTIVE', hasActive: true }
}
