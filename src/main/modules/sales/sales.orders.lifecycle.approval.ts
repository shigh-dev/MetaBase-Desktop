// src/main/modules/sales/sales.orders.lifecycle.approval.ts
import { createHash } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { isInventoryRecord } from '../../../shared/contracts/inventory-validation'
import { fingerprintSalesOrderLines } from './sales.orders.audit'
import type { SalesActor } from './sales.permission-definitions'

type Tx = Prisma.TransactionClient
type Order = Prisma.SalesOrderGetPayload<{ include: { lines: true } }>

export function localSalesOrderDigest(order: Order): string {
  const lines = [...order.lines].sort((a, b) => a.lineKey.localeCompare(b.lineKey)).map(line => ({
    lineKey: line.lineKey, id: line.id, quantityScale: line.quantityScale, baseQuantityScale: line.baseQuantityScale,
    conversionNumerator: line.conversionNumerator.toString(), conversionDenominator: line.conversionDenominator.toString(),
    unitOwnerKey: line.unitOwnerKey, discountMinor: line.discountMinor.toString(), taxMinor: line.taxMinor.toString(),
    taxableAmountMinor: line.taxableAmountMinor.toString(), lineTotalMinor: line.lineTotalMinor.toString(),
    priceListItemIdSnapshot: line.priceListItemIdSnapshot
  }))
  return createHash('sha256').update(JSON.stringify({ tenantId: order.tenantId, legalEntityId: order.legalEntityId,
    branchId: order.branchId, orderId: order.id, customerPartyId: order.customerPartyId,
    warehouseId: order.fulfillmentWarehouseId, orderCode: order.orderCode, orderDate: order.orderDate.toISOString(),
    expectedLineCount: order.expectedLineCount, linesDigest: fingerprintSalesOrderLines(order.lines), lines
  }), 'utf8').digest('hex')
}

export async function salesOrderApprovalEvidence(
  tx: Tx, actor: SalesActor,
  order: Order
): Promise<{ kind: 'NONE' | 'ACTIVE' | 'APPROVED' | 'APPLIED' | 'LOCAL'; hasActive: boolean }> {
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
  if (!current) {
    if (!order.approvalReference?.startsWith('LOCAL-SALES:')) return { kind: 'NONE', hasActive: false }
    if (order.status === 'DRAFT' || !order.confirmedAt || !order.approvedAt ||
      order.requestedById !== order.confirmedById || order.approvedById !== order.confirmedById ||
      order.creditCheckPassed !== true || order.creditApprovalReference !== order.approvalReference ||
      order.fulfillmentPolicy !== 'CHECK_ON_DELIVERY' || !isInventoryRecord(order.taxSummarySnapshot) ||
      order.taxSummarySnapshot.calculationStatus !== 'FINAL' || order.taxSummarySnapshot.finalTaxDetermined !== true ||
      order.taxSummarySnapshot.calculationMode !== 'R08_NO_APPLICABLE_RULE' ||
      order.lines.length !== order.expectedLineCount || order.confirmedLineCount !== order.expectedLineCount ||
      order.lines.some(line => line.confirmedQuantityScaled !== line.orderedQuantityScaled ||
        line.confirmedBaseQuantityScaled !== line.orderedBaseQuantityScaled || line.taxMinor !== 0n ||
        line.discountMinor !== 0n)) throw new RpcFault('CONFLICT')
    const eventId = order.approvalReference.slice('LOCAL-SALES:'.length)
    const event = await tx.auditEvent.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: order.legalEntityId, branchId: order.branchId,
      eventId, resourceType: 'SALES_ORDER', resourceId: order.id,
      actionCode: 'SALES_ORDER_CONFIRM_LOCAL', outcome: 'SUCCESS'
    }, select: { afterSnapshot: true, afterStateHash: true, resourceVersionAfter: true,
      actorUserId: true } })
    if (!event || !isInventoryRecord(event.afterSnapshot) ||
      event.afterSnapshot.status !== 'CONFIRMED' || event.afterSnapshot.creditAccepted !== true ||
      event.afterSnapshot.scopeDigest !== localSalesOrderDigest(order) ||
      event.afterSnapshot.linesDigest !== fingerprintSalesOrderLines(order.lines) ||
      event.afterSnapshot.version !== event.resourceVersionAfter ||
      event.resourceVersionAfter === null || event.resourceVersionAfter > order.version ||
      !event.actorUserId || event.actorUserId !== order.requestedById ||
      event.afterStateHash !== createHash('sha256').update(JSON.stringify(event.afterSnapshot), 'utf8').digest('hex'))
      throw new RpcFault('CONFLICT')
    return { kind: 'LOCAL', hasActive: true }
  }
  if (order.approvalReference?.startsWith('LOCAL-SALES:')) throw new RpcFault('CONFLICT')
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

export async function localSalesOwnerBlocker(tx: Tx, actor: SalesActor,
  legalEntityId: string, branchId: string): Promise<'LOCAL_OWNER_REQUIRED' | 'LOCAL_SETTINGS_DISABLED' | null> {
  const now = new Date()
  const members = await tx.userMembership.findMany({ where: {
    tenantId: actor.tenantId, status: 'ACTIVE', archivedAt: null
  }, select: { id: true, userId: true, expiresAt: true, user: { select: { status: true } } }, take: 2 })
  if (members.length !== 1 || members[0].id !== actor.membershipId ||
    members[0].userId !== actor.userId || members[0].user.status !== 'ACTIVE' ||
    (members[0].expiresAt && members[0].expiresAt <= now)) return 'LOCAL_OWNER_REQUIRED'
  const owner = await tx.roleAssignment.findFirst({ where: {
    tenantId: actor.tenantId, membershipId: actor.membershipId, status: 'ACTIVE',
    scope: 'TENANT', targetKey: `TENANT:${actor.tenantId}`, revokedAt: null,
    legalEntityId: null, branchId: null, validFrom: { lte: now },
    OR: [{ validUntil: null }, { validUntil: { gt: now } }],
    role: { is: { tenantId: actor.tenantId, ownerKey: actor.tenantId, code: 'OWNER', kind: 'TENANT', status: 'ACTIVE',
      isSystemProtected: true, isAssignable: false, archivedAt: null } }
  }, select: { id: true } })
  if (!owner) return 'LOCAL_OWNER_REQUIRED'
  const [tenant, branch] = await Promise.all([
    tx.tenantSettings.findUnique({ where: { tenantId: actor.tenantId }, select: { allowOfflineOperation: true } }),
    tx.branchSettings.findFirst({ where: { tenantId: actor.tenantId, legalEntityId, branchId },
      select: { allowOfflineSales: true } })
  ])
  return tenant?.allowOfflineOperation && branch?.allowOfflineSales ? null : 'LOCAL_SETTINGS_DISABLED'
}
