// src\main\modules\sales\sales.integrity.audit.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { SalesIntegrityIssue, SalesIntegritySegment } from
  '../../../shared/contracts/sales/sales-integrity/sales-integrity'
import type { SalesActor } from './sales.permission-definitions'

export async function inspectSalesAuditEvidence(
  tx: Prisma.TransactionClient, actor: SalesActor, scope: {
    legalEntityId: string; branchId: string
  }, ids: { orderId: string; deliveryIds: readonly string[]; invoiceIds: readonly string[] }
): Promise<SalesIntegritySegment> {
  const records = [
    { type: 'SALES_ORDER', id: ids.orderId, create: 'SALES_ORDER_CREATE_DRAFT' },
    ...ids.deliveryIds.map((id) => ({type: 'DELIVERY_NOTE', id, create: 'SALES_DELIVERY_CREATE_DRAFT'})),
    ...ids.invoiceIds.map((id) => ({type: 'SALES_INVOICE', id, create: 'SALES_INVOICE_CREATE_DRAFT'}))
  ]
  const issues: SalesIntegrityIssue[] = []
  const matches = await tx.auditEvent.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: scope.legalEntityId,
    branchId: scope.branchId,
    resourceId: { in: records.map((item) => item.id) },
    resourceType: { in: ['SALES_ORDER', 'DELIVERY_NOTE', 'SALES_INVOICE'] },
    outcome: 'SUCCESS'
  }, select: { resourceType: true, resourceId: true, actionCode: true,
    chainKey: true, chainSequence: true, previousEventHash: true,
    eventHash: true, resourceVersionAfter: true }, take: 1001 })
  if (matches.length > 1000) {
    issues.push('AUDIT_EVENT_INVALID')
    return { examined: matches.length, valid: false, issues }
  }
  const bySource = new Map<string, typeof matches>()
  for (const event of matches) {
    const key = `${event.resourceType}:${event.resourceId}`
    bySource.set(key, [...(bySource.get(key) ?? []), event])
  }
  for (const source of records) {
    const entries = bySource.get(`${source.type}:${source.id}`) ?? []
    if (entries.filter((entry) => entry.actionCode === source.create &&
      entry.resourceVersionAfter === 1).length !== 1) {
      issues.push('AUDIT_EVIDENCE_MISSING')
    }
  }
  const byChain = new Map<string, typeof matches>()
  for (const event of matches) {
    if (event.chainSequence <= 0n || !/^[a-f0-9]{64}$/.test(event.eventHash) ||
      (event.previousEventHash !== null && !/^[a-f0-9]{64}$/.test(event.previousEventHash))) {
      issues.push('AUDIT_EVENT_INVALID')
    }
    const key = `${event.chainKey}`
    byChain.set(key, [...(byChain.get(key) ?? []), event])
  }
  for (const entries of byChain.values()) {
    const indices = new Map(entries.map((item) => [item.chainSequence.toString(), item]))
    if (indices.size !== entries.length) issues.push('AUDIT_EVENT_INVALID')
    for (const item of entries) {
      const previous = indices.get((item.chainSequence - 1n).toString())
      if (previous && item.previousEventHash !== previous.eventHash) {
        issues.push('AUDIT_CHAIN_LINK_MISMATCH')
      }
    }
  }
  return { examined: matches.length, valid: issues.length === 0,
    issues: [...new Set(issues)] }
}
