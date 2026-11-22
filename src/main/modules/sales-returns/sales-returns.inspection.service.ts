// src\main\modules\sales-returns\sales-returns.inspection.service.ts
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import { isSalesReturnInspectionRequest } from '../../../shared/contracts/sales/sales-returns/sales-return-inspection'
import type { SalesReturnInspectionRequest, SalesReturnInspectionResult } from
  '../../../shared/contracts/sales/sales-returns/sales-return-inspection'
import { authorizeSalesReturn } from './sales-returns.access'
import { verifySalesScope, verifySalesCustomer } from '../sales/sales.orders.eligibility'

export async function appendReturnOperationAudit(tx: Prisma.TransactionClient,
  actor: AuthorizedFeatureActor, input: {
    legalEntityId: string; branchId: string; returnId: string;
    action: string; beforeVersion: number; afterVersion: number;
    data: Record<string, unknown>
  }): Promise<void> {
  const chainKey = `sales-returns.operations.v1:desktop:${actor.deviceId}`
  const previous = await tx.auditEvent.findFirst({ where: {
    tenantId: actor.tenantId, chainKey
  }, select: { chainSequence: true, eventHash: true }, orderBy: { chainSequence: 'desc' } })
  const sequence = (previous?.chainSequence ?? 0n) + 1n
  if (sequence > 9223372036854775807n) throw new RpcFault('CONFLICT')
  const eventId = randomUUID()
  const occurredAt = new Date()
  const before = { version: input.beforeVersion }
  const after = { version: input.afterVersion, ...input.data }
  const changes = { names: ['version', 'status', 'lines', 'postedLineCount'] }
  const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex')
  const originNodeKey = `desktop:${actor.deviceId}`
  const envelope = { eventId, tenantId: actor.tenantId, chainKey,
    chainSequence: sequence.toString(), previousEventHash: previous?.eventHash ?? null,
    resourceId: input.returnId, actorUserId: actor.userId,
    occurredAt: occurredAt.toISOString(), afterSnapshot: after, changedFieldsSnapshot: changes }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId,
    actorKind: 'USER', category: 'BUSINESS_OPERATION', outcome: 'SUCCESS', origin: 'DESKTOP',
    actionCode: input.action, resourceType: 'SALES_RETURN', resourceId: input.returnId,
    resourceLegalEntityId: input.legalEntityId, resourceBranchId: input.branchId,
    resourceVersionBefore: input.beforeVersion, resourceVersionAfter: input.afterVersion,
    beforeSnapshot: before, afterSnapshot: after, changedFieldsSnapshot: changes,
    hasFieldChanges: true, beforeStateHash: hash(before), afterStateHash: hash(after),
    changeSetHash: hash(changes), containsPersonalData: false, containsSensitiveData: false,
    sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'sales-returns.operations.v1', payloadRedacted: true,
    payloadOmitted: false, originNodeKey, originDeviceId: actor.deviceId,
    chainKey, chainSequence: sequence, previousEventHash: previous?.eventHash ?? null,
    eventHash: hash(envelope), hashAlgorithm: 'SHA-256', canonicalizationVersion: 1,
    metadata: { stockPosted: input.action === 'SALES_RETURN_RECEIPT_STOCK_POST' }, occurredAt
  }, select: { id: true } })
}

function rethrow(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2034' || error.code === 'P2002') throw new RpcFault('CONFLICT')
    if (error.code === 'P2025' || error.code === 'P2003') throw new RpcFault('INVALID_REQUEST')
  }
  throw error
}

export const salesReturnInspectionService = {
  async inspect(context: RpcContext,
    input: SalesReturnInspectionRequest): Promise<SalesReturnInspectionResult> {
    if (!isSalesReturnInspectionRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesReturn(context, input, true)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx) => {
        await verifySalesScope(tx, actor, input.legalEntityId, input.branchId)
        const scope = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId }
        const doc = await tx.salesReturn.findFirst({ where: {
          ...scope, id: input.salesReturnId, version: input.expectedVersion,
          status: 'DRAFT'
        }, include: { lines: true } })
        if (!doc || !doc.customerPartyId || doc.expectedLineCount < 1 ||
          doc.expectedLineCount > 100 || doc.expectedLineCount !== doc.lines.length ||
          doc.postedLineCount !== 0 || doc.lines.length !== input.lines.length) {
          throw new RpcFault('CONFLICT')
        }
        await verifySalesCustomer(tx, actor, doc.customerPartyId, true)
        const source = await tx.salesInvoice.findFirst({ where: {
          ...scope, id: doc.originalSalesInvoiceId, status: 'POSTED'
        }, select: { id: true, postedAt: true, postedById: true } })
        if (!source || !source.postedAt || !source.postedById) throw new RpcFault('CONFLICT')
        const requested = new Map(input.lines.map(line => [line.salesReturnLineId, line]))
        if (requested.size !== doc.lines.length) throw new RpcFault('CONFLICT')
        let restock = 0
        let quarantine = 0
        const lock = await tx.salesReturn.updateMany({ where: {
          ...scope, id: doc.id, version: doc.version, status: 'DRAFT'
        }, data: { version: { increment: 1 }, updatedById: actor.userId } })
        if (lock.count !== 1) throw new RpcFault('CONFLICT')
        const now = new Date()
        for (const line of doc.lines) {
          const item = requested.get(line.id)
          if (!item || line.status !== 'DRAFT' || !line.isStockItem ||
            line.returnedQuantityScaled <= 0n || line.returnedBaseQuantityScaled <= 0n ||
            line.acceptedQuantityScaled !== 0n || line.rejectedQuantityScaled !== 0n ||
            line.restockQuantityScaled !== 0n || line.quarantineQuantityScaled !== 0n ||
            line.scrapQuantityScaled !== 0n || line.acceptedBaseQuantityScaled !== 0n ||
            line.restockBaseQuantityScaled !== 0n || line.quarantineBaseQuantityScaled !== 0n ||
            line.scrapBaseQuantityScaled !== 0n || line.qualityInspectionPassed !== null ||
            line.inspectedAt !== null || line.requiresLotVerification ||
            line.requiresSerialVerification || line.lotNumberSnapshot ||
            line.serialNumberSnapshot || line.expiryDateSnapshot) throw new RpcFault('CONFLICT')
          const good = item.condition === 'GOOD' && item.disposition === 'RESTOCK'
          if (good) restock += 1
          else quarantine += 1
          const changed = await tx.salesReturnLine.updateMany({ where: {
            ...scope, id: line.id, salesReturnId: doc.id, version: line.version,
            status: 'DRAFT'
          }, data: {
            condition: item.condition, disposition: item.disposition,
            qualityInspectionRequired: true, qualityInspectionPassed: good,
            qualityInspectionReference: item.inspectionReference,
            acceptedQuantityScaled: good ? line.returnedQuantityScaled : 0n,
            acceptedBaseQuantityScaled: good ? line.returnedBaseQuantityScaled : 0n,
            restockQuantityScaled: good ? line.returnedQuantityScaled : 0n,
            restockBaseQuantityScaled: good ? line.returnedBaseQuantityScaled : 0n,
            quarantineQuantityScaled: good ? 0n : line.returnedQuantityScaled,
            quarantineBaseQuantityScaled: good ? 0n : line.returnedBaseQuantityScaled,
            inspectedAt: now, updatedById: actor.userId,
            version: { increment: 1 }
          } })
          if (changed.count !== 1) throw new RpcFault('CONFLICT')
        }
        await appendReturnOperationAudit(tx, actor, {
          legalEntityId: doc.legalEntityId, branchId: doc.branchId,
          returnId: doc.id, action: 'SALES_RETURN_INSPECTION_RECORDED',
          beforeVersion: doc.version, afterVersion: doc.version + 1,
          data: { status: 'DRAFT', inspectedLineCount: doc.lines.length,
            restockCandidateCount: restock, quarantinedLineCount: quarantine,
            stockPosted: false }
        })
        return { salesReturnId: doc.id, status: 'DRAFT' as const,
          version: doc.version + 1, inspectedLineCount: doc.lines.length,
          restockCandidateCount: restock, quarantinedLineCount: quarantine,
          requiresApproval: true as const, stockPosted: false as const }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error) { return rethrow(error) }
  }
}
