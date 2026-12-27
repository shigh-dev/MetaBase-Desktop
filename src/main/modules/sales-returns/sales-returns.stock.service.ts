import { appendStockLedgerMovement } from '../inventory/inventory.stock-ledger.service'
// src\main\modules\sales-returns\sales-returns.stock.service.ts
import { createHash } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from
  '../inventory/inventory.permission-definitions'
import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'
import { isSalesReturnStockRequest } from
  '../../../shared/contracts/sales/sales-returns/sales-return-inspection'
import type { SalesReturnStockRequest, SalesReturnStockPreviewResult,
  SalesReturnStockPostResult } from
  '../../../shared/contracts/sales/sales-returns/sales-return-inspection'
import { authorizeSalesReturn, SALES_RETURNS_PERMISSIONS } from './sales-returns.access'
import { appendReturnOperationAudit } from './sales-returns.inspection.service'
import { verifySalesScope, verifySalesCustomer } from '../sales/sales.orders.eligibility'

const MAX_INT = 9223372036854775807n
type Document = Prisma.SalesReturnGetPayload<{ include: { lines: true } }>
const obj = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
export function fingerprintSalesReturnStockApproval(doc: Document): string {
  const fields = { id: doc.id, originalSalesInvoiceId: doc.originalSalesInvoiceId,
    returnCode: doc.returnCode, reason: doc.reason, customerPartyId: doc.customerPartyId,
    lines: [...doc.lines].sort((a, b) => a.lineKey.localeCompare(b.lineKey)).map(line => ({
      id: line.id, invoiceLineId: line.originalSalesInvoiceLineId, lineKey: line.lineKey,
      productId: line.productId, variantId: line.productVariantId,
      warehouseId: line.warehouseId, unitId: line.unitId,
      returnedQuantityScaled: line.returnedQuantityScaled.toString(),
      returnedBaseQuantityScaled: line.returnedBaseQuantityScaled.toString(),
      condition: line.condition, disposition: line.disposition,
      qualityInspectionPassed: line.qualityInspectionPassed,
      acceptedQuantityScaled: line.acceptedQuantityScaled.toString(),
      restockQuantityScaled: line.restockQuantityScaled.toString(),
      qualityInspectionReference: line.qualityInspectionReference
    })), taxSummarySnapshot: doc.taxSummarySnapshot,
    currencyTotalsSnapshot: doc.currencyTotalsSnapshot }
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex')
}
async function verifyApproval(tx: Prisma.TransactionClient, actor: {
  tenantId: string; userId: string
}, doc: Document): Promise<void> {
  if (!doc.requiresApproval || !doc.createdById || !doc.approvedById ||
    !doc.approvedAt || !doc.approvalReference || doc.createdById === doc.approvedById ||
    actor.userId === doc.approvedById) throw new RpcFault('ACCESS_DENIED')
  const matches = await tx.approvalRequest.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: doc.legalEntityId, branchId: doc.branchId,
    resourceLegalEntityId: doc.legalEntityId, resourceBranchId: doc.branchId,
    resourceType: 'SALES_RETURN', resourceId: doc.id,
    actionCode: 'sales-returns.return.approve', category: 'SALE',
    source: 'WORKFLOW', executionMode: 'ONLINE_REQUIRED', status: 'APPLIED',
    resourceFingerprint: fingerprintSalesReturnStockApproval(doc),
    resultDocumentType: 'SALES_RETURN', resultDocumentId: doc.id,
    resultDocumentVersion: doc.version, requiresOnlineVerification: true,
    requiresSeparationOfDuties: true, allowRequesterApproval: false,
    requiresFreshResourceVersion: true, requiresRevalidationBeforeApply: true
  }, take: 2 })
  if (matches.length !== 1) throw new RpcFault('ACCESS_DENIED')
  const approval = matches[0]
  if (approval.resourceVersion === null || approval.resourceVersion > doc.version ||
    !approval.approvedAt || !approval.appliedAt ||
    approval.approvedAt > approval.appliedAt || approval.appliedAt > doc.approvedAt! ||
    approval.policyVersion < 1 || !approval.policyKey ||
    approval.minimumApproverCount < 1 || approval.totalStepCount < 1 ||
    approval.totalStepCount > 100 || approval.verifiedApprovalCount > 100 ||
    approval.verifiedApprovalCount < approval.minimumApproverCount ||
    approval.verifiedRejectionCount !== 0 ||
    (approval.expiresAt !== null && approval.expiresAt <= new Date()) ||
    !approval.requestedByMembershipId || !approval.appliedByMembershipId ||
    doc.approvalReference !== (approval.finalApprovalReference ?? approval.requestKey)) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const [steps, decisions, requester, applier] = await Promise.all([
    tx.approvalStep.findMany({ where: { tenantId: actor.tenantId,
      approvalRequestId: approval.id }, select: { status: true,
      requireDistinctApprovers: true, requireOnlineDecision: true,
      allowSelfApproval: true }, take: 101 }),
    tx.approvalDecision.findMany({ where: { tenantId: actor.tenantId,
      approvalRequestId: approval.id }, select: { type: true, origin: true,
      verificationStatus: true, decidedByMembershipId: true,
      decidedByUserId: true, revokesDecisionId: true }, take: 101 }),
    tx.userMembership.findFirst({ where: { tenantId: actor.tenantId,
      id: approval.requestedByMembershipId, userId: doc.createdById,
      status: 'ACTIVE' }, select: { id: true } }),
    tx.userMembership.findFirst({ where: { tenantId: actor.tenantId,
      id: approval.appliedByMembershipId, userId: doc.approvedById,
      status: 'ACTIVE' }, select: { id: true } })
  ])
  if (!requester || !applier || steps.length !== approval.totalStepCount ||
    steps.some(step => step.status !== 'APPROVED' ||
      !step.requireDistinctApprovers || !step.requireOnlineDecision || step.allowSelfApproval) ||
    decisions.length !== approval.verifiedApprovalCount ||
    decisions.some(decision => decision.type !== 'APPROVE' ||
      decision.origin !== 'INTERACTIVE' || decision.verificationStatus !== 'VERIFIED' ||
      decision.revokesDecisionId !== null || !decision.decidedByMembershipId ||
      !decision.decidedByUserId ||
      decision.decidedByMembershipId === approval.requestedByMembershipId ||
      decision.decidedByUserId === doc.createdById) ||
    new Set(decisions.map(decision => decision.decidedByMembershipId)).size !== decisions.length) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const identities = decisions.map(row => row.decidedByMembershipId)
    .filter((id): id is string => id !== null)
  const memberships = await tx.userMembership.findMany({ where: {
    tenantId: actor.tenantId, id: { in: identities }, status: 'ACTIVE'
  }, select: { id: true, userId: true }, take: 101 })
  const users = new Map(memberships.map(m => [m.id, m.userId]))
  if (memberships.length !== decisions.length ||
    decisions.some(d => !d.decidedByMembershipId ||
      users.get(d.decidedByMembershipId) !== d.decidedByUserId)) {
    throw new RpcFault('ACCESS_DENIED')
  }
}
function conflict(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError &&
    ['P2034', 'P2002'].includes(error.code)) throw new RpcFault('CONFLICT')
  throw error
}
export const salesReturnStockService = {
  async preview(context: RpcContext, input: SalesReturnStockRequest):
    Promise<SalesReturnStockPreviewResult> {
    if (!isSalesReturnStockRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesReturn(context, input, false)
    await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.MOVEMENTS_VIEW,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    const doc = await db.salesReturn.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId: input.legalEntityId, branchId: input.branchId,
      id: input.salesReturnId }, include: { lines: true } })
    if (!doc || !doc.customerPartyId) throw new RpcFault('INVALID_REQUEST')
    await db.$transaction(tx => verifySalesCustomer(tx, actor, doc.customerPartyId!, true))
    const blockers: string[] = []
    if (doc.version !== input.expectedVersion) blockers.push('STALE_VERSION')
    if (doc.status !== 'APPROVED') blockers.push('APPROVAL_REQUIRED')
    if (!doc.approvalReference || !doc.approvedById || !doc.approvedAt) {
      blockers.push('APPLIED_APPROVAL_EVIDENCE_REQUIRED')
    }
    if (!obj(doc.taxSummarySnapshot) || doc.taxSummarySnapshot.finalTaxDetermined !== true) {
      blockers.push('RETURN_TAX_REVIEW_REQUIRED')
    }
    if (doc.expectedLineCount < 1 || doc.expectedLineCount > 100 ||
      doc.lines.length !== doc.expectedLineCount || doc.postedLineCount > 0) {
      blockers.push('LINE_COUNT_OR_POSTING_CONFLICT')
    }
    if (doc.lines.some(line => line.disposition !== 'RESTOCK' || line.condition !== 'GOOD' ||
      line.qualityInspectionPassed !== true || !line.qualityInspectionReference ||
      !['APPROVED', 'POSTED'].includes(line.status))) blockers.push('INSPECTION_INCOMPLETE')
    blockers.push('ONLINE_APPROVAL_AND_INVENTORY_REVALIDATION_REQUIRED')
    return { salesReturnId: doc.id, status: doc.status, version: doc.version,
      expectedLineCount: doc.expectedLineCount, postedLineCount: doc.postedLineCount,
      pendingRestockLineCount: doc.lines.filter(l => l.status !== 'POSTED' &&
        l.disposition === 'RESTOCK').length, isPreviewOnly: true,
      canPostNow: false, blockers }
  },
  async post(context: RpcContext, input: SalesReturnStockRequest):
    Promise<SalesReturnStockPostResult> {
    if (!isSalesReturnStockRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesReturn(context, input, false)
    await authorizeFeatureOperation(context, SALES_RETURNS_PERMISSIONS.STOCK,
      { scope: 'BRANCH', legalEntityId: input.legalEntityId, branchId: input.branchId })
    await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.MOVEMENTS_POST,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async tx => {
        await verifySalesScope(tx, actor, input.legalEntityId, input.branchId)
        const scope = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId }
        const doc = await tx.salesReturn.findFirst({ where: {
          ...scope, id: input.salesReturnId, version: input.expectedVersion,
          status: 'APPROVED'
        }, include: { lines: true } })
        if (!doc || !doc.customerPartyId || !doc.approvedAt || !doc.approvedById ||
          doc.expectedLineCount < 1 || doc.expectedLineCount > 100 ||
          doc.expectedLineCount !== doc.lines.length || doc.postedLineCount !== 0 ||
          !obj(doc.taxSummarySnapshot) || doc.taxSummarySnapshot.finalTaxDetermined !== true ||
          doc.lines.some(l => l.status !== 'APPROVED' || l.disposition !== 'RESTOCK' ||
            l.condition !== 'GOOD' || l.qualityInspectionPassed !== true ||
            !l.inspectedAt || !l.qualityInspectionReference ||
            !l.isStockItem || l.requiresLotVerification || l.requiresSerialVerification ||
            l.lotNumberSnapshot || l.serialNumberSnapshot || l.expiryDateSnapshot ||
            l.returnedQuantityScaled <= 0n || l.returnedBaseQuantityScaled <= 0n ||
            l.acceptedQuantityScaled !== l.returnedQuantityScaled ||
            l.acceptedBaseQuantityScaled !== l.returnedBaseQuantityScaled ||
            l.restockQuantityScaled !== l.returnedQuantityScaled ||
            l.restockBaseQuantityScaled !== l.returnedBaseQuantityScaled ||
            l.rejectedQuantityScaled !== 0n || l.quarantineQuantityScaled !== 0n ||
            l.scrapQuantityScaled !== 0n || l.quarantineBaseQuantityScaled !== 0n ||
            l.scrapBaseQuantityScaled !== 0n || !l.warehouseId)) throw new RpcFault('CONFLICT')
        await verifySalesCustomer(tx, actor, doc.customerPartyId, true)
        const invoice = await tx.salesInvoice.findFirst({ where: {
          ...scope, id: doc.originalSalesInvoiceId, status: 'POSTED'
        }, include: { lines: true, currencyTotals: true } })
        if (!invoice || !invoice.postedAt || !invoice.postedById ||
          invoice.currencyTotals.length !== 1 || !invoice.currencyTotals[0].isFinalized) {
          throw new RpcFault('CONFLICT')
        }
        const originalById = new Map(invoice.lines.map(line => [line.id, line]))
        for (const line of doc.lines) {
          const original = line.originalSalesInvoiceLineId ? originalById.get(line.originalSalesInvoiceLineId) : undefined
          if (!original || original.status !== 'POSTED' ||
            original.productId !== line.productId ||
            original.productVariantId !== line.productVariantId ||
            original.unitId !== line.unitId || original.warehouseId !== line.warehouseId ||
            original.invoicedQuantityScaled < line.returnedQuantityScaled ||
            original.invoicedBaseQuantityScaled < line.returnedBaseQuantityScaled ||
            original.currencyCode !== line.currencyCode ||
            original.conversionNumerator !== line.conversionNumerator ||
            original.conversionDenominator !== line.conversionDenominator ||
            original.quantityScale !== line.quantityScale ||
            original.baseQuantityScale !== line.baseQuantityScale ||
            original.requiresLotTracking || original.requiresSerialTracking ||
            original.requiresExpiryCheck || !original.isStockItem) {
            throw new RpcFault('CONFLICT')
          }
        }
        const noteIds=[...new Set(invoice.lines.flatMap(line=>line.deliveryNoteId?[line.deliveryNoteId]:[]))]
        const deliveries=await tx.deliveryNote.findMany({where:{...scope,id:{in:noteIds},salesOrderId:invoice.salesOrderId,status:'POSTED'},include:{lines:true}})
        if (deliveries.length!==noteIds.length||deliveries.some(note=>!note.postedAt||!note.postedById)) {
          throw new RpcFault('CONFLICT')
        }
        const deliveredById = new Map(deliveries.flatMap(note=>note.lines.map(line=>[line.id,line] as const)))
        const sourceRequests = doc.lines.map(line => {
          const original = line.originalSalesInvoiceLineId ? originalById.get(line.originalSalesInvoiceLineId) : undefined
          if (!original) throw new RpcFault('CONFLICT')
          const delivered = original.deliveryNoteLineId ? deliveredById.get(original.deliveryNoteLineId) : undefined
          if (!original.requiresStockMovement && (!delivered || delivered.deliveryNoteId!==original.deliveryNoteId || delivered.warehouseId!==original.warehouseId ||
            !delivered.sourceStockMovementId || !delivered.sourceStockMovementEventId)) {
            throw new RpcFault('CONFLICT')
          }
          const identity = original.requiresStockMovement
            ? { sourceType: 'SALES_INVOICE' as const, sourceDocumentId: invoice.id, sourceLineKey: original.lineKey }
            : { sourceType: 'DELIVERY_NOTE' as const, sourceDocumentId: delivered!.deliveryNoteId, sourceLineKey: delivered!.lineKey }
          return { original, delivered, identity }
        })
        const sourceKey = (row: {sourceType: string; sourceDocumentId: string; sourceLineKey: string}) =>
          JSON.stringify([row.sourceType, row.sourceDocumentId, row.sourceLineKey])
        const sources = await tx.stockMovement.findMany({ where: {
          ...scope, movementType: 'SALES_ISSUE', OR: sourceRequests.map(row => row.identity)
        }, select: { id: true, eventId: true, sourceType: true, sourceDocumentId: true,
          sourceLineKey: true, quantityDeltaScaled: true, baseQuantityDeltaScaled: true },
          take: doc.lines.length + 1 })
        // Each requested source must have exactly one matching issue. Never silently truncate duplicates.
        if (sources.length > doc.lines.length) throw new RpcFault('CONFLICT')
        const sourcesByKey = new Map(sources.map(source => [sourceKey(source), source]))
        if (sourcesByKey.size !== sources.length) throw new RpcFault('CONFLICT')
        for (const { original, delivered, identity } of sourceRequests) {
          const source = sourcesByKey.get(sourceKey(identity))
          if (!source || source.quantityDeltaScaled !== -original.invoicedQuantityScaled ||
            source.baseQuantityDeltaScaled !== -original.invoicedBaseQuantityScaled ||
            (delivered && (source.id !== delivered.sourceStockMovementId ||
              source.eventId !== delivered.sourceStockMovementEventId))) throw new RpcFault('CONFLICT')
        }
        if (await tx.stockMovement.findFirst({ where: {
          tenantId: actor.tenantId, reversesMovementId: { in: sources.map(source => source.id) }
        }, select: { id: true } })) throw new RpcFault('CONFLICT')
        await verifyApproval(tx, actor, doc)
        const changed = await tx.salesReturn.updateMany({ where: {
          ...scope, id: doc.id, version: doc.version, status: 'APPROVED',
          postedLineCount: 0
        }, data: { postedLineCount: doc.lines.length,
          updatedById: actor.userId, version: { increment: 1 } } })
        if (changed.count !== 1) throw new RpcFault('CONFLICT')
        const now = new Date()
        const movementIds: string[] = []
        const referenceReads = new Map<string, Promise<{ id: string } | null>>()
        function readReference(key: readonly string[], load: () => Promise<{ id: string } | null>) {
          const serialized = JSON.stringify(key)
          const existing = referenceReads.get(serialized)
          if (existing) return existing
          const result = load()
          referenceReads.set(serialized, result)
          return result
        }
        for (const line of doc.lines) {
          const warehouseId = line.warehouseId!
          const [warehouse, product, variant, unit, existing] = await Promise.all([
            readReference(['warehouse', warehouseId], () => tx.warehouse.findFirst({ where: { ...scope, id: warehouseId,
              status: 'ACTIVE', archivedAt: null, allowReceiving: true,
              isVirtualWarehouse: false, isQuarantineWarehouse: false,
              requireLocationTracking: false, requireBinTracking: false },
            select: { id: true } })),
            readReference(['product', line.productId], () => tx.product.findFirst({ where: { tenantId: actor.tenantId,
              id: line.productId, status: 'ACTIVE', trackInventory: true,
              trackLots: false, trackSerialNumbers: false, requiresExpiryDate: false },
            select: { id: true } })),
            readReference(['variant', line.productId, line.productVariantId], () => tx.productVariant.findFirst({ where: { tenantId: actor.tenantId,
              id: line.productVariantId, productId: line.productId,
              status: 'ACTIVE' }, select: { id: true } })),
            readReference(['unit', line.unitId, line.unitOwnerKey], () => tx.unit.findFirst({ where: { id: line.unitId, ownerKey: line.unitOwnerKey,
              status: 'ACTIVE' }, select: { id: true } })),
            tx.stockMovement.count({ where: { tenantId: actor.tenantId,
              branchId: doc.branchId, sourceType: 'SALES_RETURN',
              sourceDocumentId: doc.id, sourceLineKey: line.lineKey } })
          ])
          if (!warehouse || !product || !variant || !unit || existing !== 0 ||
            line.returnedQuantityScaled > MAX_INT || line.returnedBaseQuantityScaled > MAX_INT ||
            line.quantityScale < 0 || line.quantityScale > 18 ||
            line.baseQuantityScale < 0 || line.baseQuantityScale > 18 ||
            line.conversionNumerator <= 0n || line.conversionDenominator <= 0n) {
            throw new RpcFault('CONFLICT')
          }
          const draft: StockMovementDraft = {
            tenantId: actor.tenantId, legalEntityId: doc.legalEntityId,
            branchId: doc.branchId, warehouseId,
            storageLocationId: null, storageBinId: null,
            productId: line.productId, productVariantId: line.productVariantId,
            unitId: line.unitId, lotId: null, serialNumberId: null,
            movementType: 'SALES_RETURN_RECEIPT', sourceType: 'SALES_RETURN',
            sourceEventId: doc.id, sourceDocumentId: doc.id,
            sourceLineKey: line.lineKey, movementIndex: 0,
            sourceAggregateVersion: doc.version + 1,
            quantityDeltaScaled: line.restockQuantityScaled.toString(),
            quantityScale: line.quantityScale,
            baseQuantityDeltaScaled: line.restockBaseQuantityScaled.toString(),
            baseQuantityScale: line.baseQuantityScale,
            conversionNumerator: line.conversionNumerator.toString(),
            conversionDenominator: line.conversionDenominator.toString(),
            occurredAt: now.toISOString(), effectiveAt: now.toISOString()
          }
          const { movement: inserted } = await appendStockLedgerMovement(tx, draft, {
            tenantId: actor.tenantId, legalEntityId: doc.legalEntityId,
            branchId: doc.branchId, warehouseId,
            storageLocationId: null, storageBinId: null,
            productId: line.productId, productVariantId: line.productVariantId,
            unitId: line.unitId, lotId: null, serialNumberId: null,
            movementType: 'SALES_RETURN_RECEIPT', sourceType: 'SALES_RETURN',
            sourceEventId: doc.id, sourceDocumentId: doc.id,
            sourceLineKey: line.lineKey, movementIndex: 0,
            sourceAggregateVersion: doc.version + 1,
            sourceDocumentNumber: doc.returnCode, salesReturnId: doc.id,
            quantityDeltaScaled: line.restockQuantityScaled,
            quantityScale: line.quantityScale,
            baseQuantityDeltaScaled: line.restockBaseQuantityScaled,
            baseQuantityScale: line.baseQuantityScale,
            conversionNumerator: line.conversionNumerator,
            conversionDenominator: line.conversionDenominator,
            occurredAt: now, effectiveAt: now,
            actorUserId: actor.userId, originDeviceId: actor.deviceId,
            originBranchId: doc.branchId
          })
          const updated = await tx.salesReturnLine.updateMany({ where: {
            ...scope, salesReturnId: doc.id, id: line.id,
            version: line.version, status: 'APPROVED'
          }, data: { status: 'POSTED', requiresStockMovement: true,
            postedAt: now, updatedById: actor.userId,
            version: { increment: 1 } } })
          if (updated.count !== 1) throw new RpcFault('CONFLICT')
          movementIds.push(inserted.id)
        }
        await appendReturnOperationAudit(tx, actor, {
          legalEntityId: doc.legalEntityId, branchId: doc.branchId,
          returnId: doc.id, action: 'SALES_RETURN_RECEIPT_STOCK_POST',
          beforeVersion: doc.version, afterVersion: doc.version + 1,
          data: { status: 'APPROVED', postedLineCount: doc.lines.length,
            movementCount: movementIds.length, financialPostingPerformed: false,
            refundPostingPerformed: false }
        })
        return { salesReturnId: doc.id, status: 'APPROVED' as const,
          version: doc.version + 1, postedLineCount: doc.lines.length,
          stockMovementIds: movementIds, financialPostingPerformed: false as const,
          refundPostingPerformed: false as const }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error) { return conflict(error) }
  }
}
