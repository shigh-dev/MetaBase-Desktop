// src/main/modules/purchase-returns/purchase-returns.posting.workflow.ts
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { PostPurchaseReturnRequest, PostPurchaseReturnResult } from
  '../../../shared/contracts/purchase-return-posting'
import type { PurchaseReturnActor } from './purchase-returns.permission-definitions'
import { verifyPurchaseOrderScope, verifyPurchaseSupplier } from
  '../purchasing/purchasing.orders.eligibility'
import { assertPurchaseReturnLinesMatchOriginalInvoice } from
  './purchase-returns.lines.revalidate'
import { fingerprintPurchaseReturnApproval } from './purchase-returns.lifecycle.approval'
import { inspectPurchaseReturnStockReadiness } from './purchase-returns.lines.stock'
import { postPurchaseReturnIssueLine } from './purchase-returns.posting.ledger'
import { readVerifiedWeightedAverageStock, type VerifiedWeightedAverageStock } from '../inventory/inventory.weighted-average-cost.service'
import { rescaleStockQuantity } from '../inventory/inventory.balances.projection'
import { valueAvailableIssue } from '../inventory/inventory.adjustment.valuation'
import { purchaseReturnCostDigest, type ReturnStockCostRow } from './purchase-returns.credit.integrity'
import { findVerifiedPurchaseInvoiceJournal } from '../purchasing/purchasing.invoices.integrity'
import { journalPurchaseFx } from '../purchasing/purchasing.exchange-rate.service'
import { PurchaseStageFault } from '../purchasing/purchasing.policies'
import { appendPurchaseReturnStockAudit } from './purchase-returns.posting.audit'

type ReturnDocument = Prisma.PurchaseReturnGetPayload<{ include: { lines: true } }>

const localPrefix = 'LOCAL_OWNER_RETURN:'

export async function assertLocalReturnOwner(
  tx: Prisma.TransactionClient, actor: PurchaseReturnActor, document: ReturnDocument
): Promise<void> {
  const now = new Date()
  const [members, role, tenantSettings, branchSettings, approval] = await Promise.all([
    tx.userMembership.findMany({ where: { tenantId: actor.tenantId,
      status: { notIn: ['REVOKED', 'LEFT'] } }, take: 2,
      select: { id: true, userId: true, status: true, archivedAt: true, expiresAt: true } }),
    tx.role.findFirst({ where: { tenantId: actor.tenantId, ownerKey: actor.tenantId,
      code: 'OWNER', kind: 'TENANT', status: 'ACTIVE', archivedAt: null,
      isSystemProtected: true, isAssignable: false }, select: { id: true } }),
    tx.tenantSettings.findFirst({ where: { tenantId: actor.tenantId },
      select: { allowOfflineOperation: true } }),
    tx.branchSettings.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId: document.legalEntityId, branchId: document.branchId },
      select: { allowOfflinePurchases: true } }),
    tx.approvalRequest.findFirst({ where: { tenantId: actor.tenantId,
      resourceType: 'PURCHASE_RETURN', resourceId: document.id }, select: { id: true } })
  ])
  const member = members[0]
  if (document.tenantId !== actor.tenantId || members.length !== 1 || !member ||
    member.id !== actor.membershipId || member.userId !== actor.userId ||
    member.status !== 'ACTIVE' || member.archivedAt !== null ||
    (member.expiresAt !== null && member.expiresAt <= now) || !role ||
    !tenantSettings?.allowOfflineOperation || !branchSettings?.allowOfflinePurchases || approval) {
    throw new PurchaseStageFault('ACCESS_DENIED', 'RETURN_LOCAL_OWNER_OR_SETTINGS_REQUIRED')
  }
  const assignment = await tx.roleAssignment.findFirst({ where: {
    tenantId: actor.tenantId, membershipId: actor.membershipId, roleId: role.id,
    scope: 'TENANT', targetKey: `TENANT:${actor.tenantId}`, status: 'ACTIVE', revokedAt: null,
    validFrom: { lte: now }, OR: [{ validUntil: null }, { validUntil: { gt: now } }]
  }, select: { id: true } })
  if (!assignment) throw new PurchaseStageFault('ACCESS_DENIED', 'RETURN_LOCAL_OWNER_ASSIGNMENT_REQUIRED')
}

export function localReturnApprovalReference(document: ReturnDocument): string {
  return localPrefix + fingerprintPurchaseReturnApproval(document)
}

async function verifyLocalReturnApproval(
  tx: Prisma.TransactionClient, actor: PurchaseReturnActor, document: ReturnDocument
): Promise<void> {
  await assertLocalReturnOwner(tx, actor, document)
  const fingerprint = fingerprintPurchaseReturnApproval(document)
  const version = document.status === 'POSTED' ? document.version - 1 : document.version
  if (!document.approvedAt || document.approvedAt > new Date() || !document.submittedAt ||
    document.submittedAt.getTime() !== document.approvedAt.getTime() ||
    document.approvedById !== actor.userId || document.requestedById !== actor.userId ||
    document.approvalReference !== localPrefix + fingerprint || version < 2 ||
    document.lines.some(line => !line.approvedAt ||
      line.approvedAt.getTime() !== document.approvedAt!.getTime())) throw new RpcFault('ACCESS_DENIED')
  const events = await tx.auditEvent.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: document.legalEntityId, branchId: document.branchId,
    resourceLegalEntityId: document.legalEntityId, resourceBranchId: document.branchId,
    resourceType: 'PURCHASE_RETURN', resourceId: document.id,
    actionCode: 'PURCHASE_RETURN_CONFIRM_LOCAL', sourceDocumentType: 'PURCHASE_INVOICE',
    sourceDocumentId: document.originalPurchaseInvoiceId, actorKind: 'USER',
    actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    origin: 'DESKTOP', category: 'BUSINESS_OPERATION', outcome: 'SUCCESS',
    redactionPolicyKey: 'purchase-returns.lifecycle.v1', occurredAt: { gte: document.approvedAt }
  }, select: { resourceVersionBefore: true, resourceVersionAfter: true, afterStateHash: true }, take: 2 })
  const hash = createHash('sha256').update(JSON.stringify({ fingerprint, status: 'APPROVED', version }), 'utf8').digest('hex')
  if (events.length !== 1 || events[0].resourceVersionBefore !== version - 1 ||
    events[0].resourceVersionAfter !== version || events[0].afterStateHash !== hash) {
    throw new RpcFault('ACCESS_DENIED')
  }
}

export async function verifyAppliedApproval(
  tx: Prisma.TransactionClient, actor: Pick<PurchaseReturnActor,'tenantId'>,
  document: ReturnDocument, historical=false
): Promise<void> {
  const fingerprint = fingerprintPurchaseReturnApproval(document)
  const approvals = await tx.approvalRequest.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: document.legalEntityId,
    branchId: document.branchId, resourceLegalEntityId: document.legalEntityId,
    resourceBranchId: document.branchId, resourceType: 'PURCHASE_RETURN',
    resourceId: document.id, resourceFingerprint: fingerprint,
    actionCode: 'purchase-returns.return.approve', category: 'PURCHASE',
    source: 'WORKFLOW', executionMode: 'ONLINE_REQUIRED', status: 'APPLIED',
    requiresOnlineVerification: true, requiresSeparationOfDuties: true,
    allowRequesterApproval: false, requiresFreshResourceVersion: true,
    requiresRevalidationBeforeApply: true,
    resultDocumentType: 'PURCHASE_RETURN', resultDocumentId: document.id,
    resultDocumentVersion: document.status === 'POSTED' ? document.version - 1 : document.version
  }, take: 2 })
  if (approvals.length !== 1) throw new RpcFault('ACCESS_DENIED')
  const approval = approvals[0]
  if (!document.approvalReference || !document.approvedAt || !document.approvedById ||
    !document.requestedById || !approval.approvedAt || !approval.appliedAt ||
    approval.approvedAt > approval.appliedAt ||
    approval.appliedAt > document.approvedAt ||
    !approval.policyKey || approval.policyVersion < 1 ||
    approval.totalStepCount < 1 || approval.minimumApproverCount < 1 ||
    approval.verifiedApprovalCount < approval.minimumApproverCount ||
    approval.verifiedRejectionCount !== 0 ||
    approval.totalStepCount > 100 || approval.verifiedApprovalCount > 100 ||
    approval.expiresAt && approval.expiresAt <= (historical&&document.postedAt?document.postedAt:new Date()) ||
    !approval.appliedByMembershipId || !approval.requestedByMembershipId ||
    document.approvalReference !== (approval.finalApprovalReference ?? approval.requestKey)) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const [steps, decisions, requester, applier] = await Promise.all([
    tx.approvalStep.findMany({ where: {
      tenantId: actor.tenantId, approvalRequestId: approval.id
    }, select: { status: true, requireDistinctApprovers: true,
      requireOnlineDecision: true, allowSelfApproval: true }, take: 101 }),
    tx.approvalDecision.findMany({ where: {
      tenantId: actor.tenantId, approvalRequestId: approval.id
    }, select: { type: true, origin: true, verificationStatus: true,
      decidedByMembershipId: true, decidedByUserId: true,
      revokesDecisionId: true }, take: 101 }),
    tx.userMembership.findFirst({ where: {
      tenantId: actor.tenantId, id: approval.requestedByMembershipId,
      userId: document.requestedById, ...(historical?{}:{status:'ACTIVE' as const})
    }, select: { id: true } }),
    tx.userMembership.findFirst({ where: {
      tenantId: actor.tenantId, id: approval.appliedByMembershipId,
      userId: document.approvedById, ...(historical?{}:{status:'ACTIVE' as const})
    }, select: { id: true } })
  ])
  if (!requester || !applier ||
    steps.length !== approval.totalStepCount || steps.some((step) =>
      step.status !== 'APPROVED' || !step.requireDistinctApprovers ||
      !step.requireOnlineDecision || step.allowSelfApproval) ||
    decisions.length !== approval.verifiedApprovalCount || decisions.some((decision) =>
      decision.type !== 'APPROVE' || decision.origin !== 'INTERACTIVE' ||
      decision.verificationStatus !== 'VERIFIED' || decision.revokesDecisionId !== null ||
      !decision.decidedByMembershipId || !decision.decidedByUserId ||
      decision.decidedByMembershipId === approval.requestedByMembershipId ||
      decision.decidedByUserId === document.requestedById) ||
    new Set(decisions.map((decision) => decision.decidedByMembershipId)).size !==
      decisions.length) throw new RpcFault('ACCESS_DENIED')
  const membershipIds = decisions.map((decision) => decision.decidedByMembershipId)
    .filter((id): id is string => id !== null)
  const memberships = await tx.userMembership.findMany({ where: {
    tenantId: actor.tenantId, id: { in: membershipIds }, ...(historical?{}:{status:'ACTIVE' as const})
  }, select: { id: true, userId: true }, take: 101 })
  const users = new Map(memberships.map((member) => [member.id, member.userId]))
  if (memberships.length !== decisions.length || decisions.some((decision) =>
    !decision.decidedByMembershipId ||
    users.get(decision.decidedByMembershipId) !== decision.decidedByUserId)) {
    throw new RpcFault('ACCESS_DENIED')
  }
}

export async function postPurchaseReturnStock(
  tx: Prisma.TransactionClient, actor: PurchaseReturnActor,
  input: PostPurchaseReturnRequest, sensitiveRead: boolean, localOwner = false
): Promise<PostPurchaseReturnResult> {
  await verifyPurchaseOrderScope(tx, actor, input.legalEntityId, input.branchId)
  const document = await tx.purchaseReturn.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: input.returnId
  }, include: { lines: { take: 101 } } })
  if (!document) throw new RpcFault('INVALID_REQUEST')
  await verifyPurchaseSupplier(tx, actor, document.supplierPartyId, sensitiveRead)
  if (!document.requiresApproval || !document.requiresStockIssue ||
    document.expectedLineCount < 1 || document.expectedLineCount > 100 ||
    document.lines.length !== document.expectedLineCount ||
    document.lines.some(line => line.tenantId !== actor.tenantId || line.legalEntityId !== document.legalEntityId ||
      line.branchId !== document.branchId || line.purchaseReturnId !== document.id ||
      line.originalPurchaseInvoiceId !== document.originalPurchaseInvoiceId) ||
    new Set(document.lines.map(line => line.lineKey)).size !== document.lines.length ||
    !document.approvedAt || !document.approvedById ||
    !document.requestedById || (!localOwner && (document.requestedById === actor.userId ||
    document.approvedById === actor.userId)) ||
    document.voidedAt !== null || document.cancelledAt !== null) {
    throw new RpcFault('CONFLICT')
  }
  if (localOwner) await verifyLocalReturnApproval(tx, actor, document)
  else {
    if (document.approvalReference?.startsWith(localPrefix)) throw new RpcFault('ACCESS_DENIED')
    await verifyAppliedApproval(tx, actor, document,document.status==='POSTED')
  }
  const existing = await tx.stockMovement.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: document.legalEntityId,
    branchId: document.branchId, sourceType: 'PURCHASE_RETURN',
    sourceDocumentId: document.id
  }, select: { id: true, sourceEventId: true, sourceLineKey: true,
    movementIndex: true, movementType: true, purchaseReturnId: true,
    purchaseInvoiceId: true, quantityDeltaScaled: true,
    baseQuantityDeltaScaled: true, warehouseId: true, productId: true,
    productVariantId: true, unitId: true, quantityScale: true,
    baseQuantityScale: true, conversionNumerator: true,
    conversionDenominator: true, sourceAggregateVersion: true }, take: 101 })
  const lines = [...document.lines].sort((a, b) => a.lineNumber - b.lineNumber)
  if (document.status === 'POSTED') {
    if (document.version !== input.version + 1 || !document.postedAt ||
      !document.postedById || document.postedLineCount !== lines.length ||
      document.sourceEventId !== document.id || existing.length !== lines.length ||
      lines.some((line) => line.status !== 'POSTED' || !line.postedAt)) {
      throw new RpcFault('CONFLICT')
    }
    const movements = new Map(existing.map((row) => [row.sourceLineKey, row]))
    if (movements.size !== lines.length || lines.some((line) => {
      const row = movements.get(line.lineKey)
      return !row || row.sourceEventId !== document.id || row.movementIndex !== 0 ||
        row.movementType !== 'PURCHASE_RETURN_ISSUE' ||
        row.purchaseReturnId !== document.id ||
        row.purchaseInvoiceId !== document.originalPurchaseInvoiceId ||
        row.warehouseId !== line.warehouseId || row.productId !== line.productId ||
        row.productVariantId !== line.productVariantId || row.unitId !== line.unitId ||
        row.quantityDeltaScaled !== 0n - line.returnedQuantityScaled ||
        row.baseQuantityDeltaScaled !== 0n - line.returnedBaseQuantityScaled ||
        row.quantityScale !== line.quantityScale ||
        row.baseQuantityScale !== line.baseQuantityScale ||
        row.conversionNumerator !== line.conversionNumerator ||
        row.conversionDenominator !== line.conversionDenominator ||
        row.sourceAggregateVersion !== document.version
    })) throw new RpcFault('CONFLICT')
    const recorded = await tx.auditEvent.findMany({ where: {
      tenantId: actor.tenantId, legalEntityId: document.legalEntityId,
      branchId: document.branchId, actionCode: 'PURCHASE_RETURN_POST_STOCK',
      resourceType: 'PURCHASE_RETURN', resourceId: document.id,
      resourceVersionAfter: document.version
    }, select: { id: true }, take: 2 })
    if (recorded.length !== 1) throw new RpcFault('CONFLICT')
    return { returnId: document.id, status: 'POSTED', version: document.version,
      sourceEventId: document.id, postedLineCount: lines.length,
      stockMovementIds: lines.map((line) => movements.get(line.lineKey)!.id) }
  }
  if (document.status !== 'APPROVED' || document.version !== input.version ||
    document.sourceEventId !== null || document.postedAt !== null || document.postedLineCount !== 0 ||
    existing.length !== 0 || lines.some((line) => line.status !== 'APPROVED' ||
      line.postedAt !== null || line.reversedAt !== null)) throw new RpcFault('CONFLICT')
  const fingerprint = await assertPurchaseReturnLinesMatchOriginalInvoice(
    tx, actor, document, sensitiveRead
  )
  const readiness = await inspectPurchaseReturnStockReadiness(tx, document)
  if (readiness.length !== lines.length || readiness.some((row) =>
    !row.sourceValid || !row.stockReady || row.stockIssueCode !== 'READY')) {
    throw new PurchaseStageFault('CONFLICT', 'RETURN_STOCK_NOT_READY')
  }
  // A purchase may be denominated in USD or another currency; inventory is valued
  // in the functional currency. Use the original verified invoice's rate and the
  // same cumulative rounding allocation as the credit ledger and stock replay.
  const invoice=await tx.purchaseInvoice.findFirst({where:{
    tenantId:actor.tenantId,legalEntityId:document.legalEntityId,branchId:document.branchId,
    id:document.originalPurchaseInvoiceId,supplierPartyId:document.supplierPartyId
  },include:{lines:true}})
  const journal=invoice?await findVerifiedPurchaseInvoiceJournal(tx,actor,invoice):null
  const payable=journal?.lines.find(line=>line.lineKey==='PAYABLE')
  const fx=journal&&payable?journalPurchaseFx(payable,journal.baseCurrencyCode):null
  if(!journal||!payable||!fx)throw new PurchaseStageFault('CONFLICT','RETURN_SOURCE_JOURNAL_UNVERIFIED')
  const now = new Date()
  // Price on the source invoice defines the supplier credit, NOT stock issue value.
  const positions=new Map<string,VerifiedWeightedAverageStock>()
  const costs=new Map<string,ReturnType<typeof valueAvailableIssue>>()
  for(const line of lines){
   if(!line.warehouseId||line.conversionNumerator!==1n||line.conversionDenominator!==1n||line.quantityScale!==line.baseQuantityScale||line.returnedQuantityScaled!==line.returnedBaseQuantityScaled)throw new RpcFault('CONFLICT')
   const key=JSON.stringify([line.warehouseId,line.productId,line.productVariantId,line.unitId])
   const stock=positions.get(key)??await readVerifiedWeightedAverageStock(tx,actor,{tenantId:actor.tenantId,legalEntityId:document.legalEntityId,branchId:document.branchId,warehouseId:line.warehouseId,productId:line.productId,productVariantId:line.productVariantId,unitId:line.unitId,storageLocationId:null,storageBinId:null,lotId:null,conversionNumerator:'1',conversionDenominator:'1',effectiveAt:now.toISOString()})
   if(stock.lastMovementPostedAt>now||stock.currencyCode!==fx.baseCurrencyCode||
     payable.currencyCode!==line.currencyCode)
     throw new PurchaseStageFault('CONFLICT','RETURN_STOCK_VALUE_OR_QUANTITY_INVALID')
   const cost=valueAvailableIssue(stock,line.returnedQuantityScaled,line.quantityScale)
   const issue=rescaleStockQuantity(line.returnedQuantityScaled,line.quantityScale,stock.quantityScale)
   costs.set(line.id,cost)
   // Repeated stock dimensions consume the remaining quantity and carrying value
   // in line order, so rounding and availability match immutable replay.
   positions.set(key,{...stock,quantityScaled:stock.quantityScaled-issue,
     availableQuantityScaled:stock.availableQuantityScaled-issue,valueMinor:stock.valueMinor-cost.totalCostMinor})
  }
  const ids: string[] = []
  const duplicate = await tx.stockMovement.findFirst({ where: {
    tenantId: actor.tenantId, branchId: document.branchId, sourceEventId: document.id,
    sourceLineKey: { in: lines.map(line => line.lineKey) }, movementIndex: 0
  }, select: { id: true } })
  if (duplicate) throw new RpcFault('CONFLICT')
  const costRows:ReturnStockCostRow[]=[]
  let lastPostedAt=now
  for (const line of lines) {
    const cost=costs.get(line.id)
    if(!cost)throw new RpcFault('CONFLICT')
    // Use actual monotonic wall-clock postings, never future-dated movements.
    let at=new Date()
    for(let attempt=0;at<=lastPostedAt&&attempt<50;attempt++){await delay(1);at=new Date()}
    if(at<=lastPostedAt)throw new PurchaseStageFault('CONFLICT','RETURN_CLOCK_ORDER_INVALID')
    const id=await postPurchaseReturnIssueLine(tx,actor,document,line,at,cost)
    lastPostedAt=at
    ids.push(id)
    costRows.push({movementId:id,lineKey:line.lineKey,totalCostMinor:cost.totalCostMinor.toString(),currencyCode:cost.costCurrencyCode})
  }
  const changedLines = await tx.purchaseReturnLine.updateMany({ where: {
      tenantId: actor.tenantId, legalEntityId: document.legalEntityId,
      branchId: document.branchId, purchaseReturnId: document.id,
      OR: lines.map(line => ({ id: line.id, version: line.version })), status: 'APPROVED'
    }, data: { status: 'POSTED', postedAt: lastPostedAt, updatedById: actor.userId,
      version: { increment: 1 } } })
  if (changedLines.count !== lines.length) throw new RpcFault('CONFLICT')
  const changed = await tx.purchaseReturn.updateMany({ where: {
    tenantId: actor.tenantId, legalEntityId: document.legalEntityId,
    branchId: document.branchId, id: document.id,
    version: document.version, status: 'APPROVED', postedLineCount: 0
  }, data: { status: 'POSTED', postedLineCount: lines.length,
    sourceEventId: document.id, postedById: actor.userId, postedAt: lastPostedAt,
    updatedById: actor.userId, version: { increment: 1 } } })
  if (changed.count !== 1) throw new RpcFault('CONFLICT')
  await appendPurchaseReturnStockAudit(tx, actor, {
    legalEntityId: document.legalEntityId, branchId: document.branchId,
    returnId: document.id, invoiceId: document.originalPurchaseInvoiceId,
    beforeVersion: document.version, afterVersion: document.version + 1,
    lineCount: lines.length, movementIds: ids, lineFingerprint: fingerprint, costDigest: purchaseReturnCostDigest(costRows)
  })
  return { returnId: document.id, status: 'POSTED', version: document.version + 1,
    sourceEventId: document.id, postedLineCount: ids.length,
    stockMovementIds: ids }
}
