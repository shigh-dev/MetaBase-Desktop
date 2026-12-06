// src/main/modules/purchase-returns/purchase-returns.draft.workflow.ts
import { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { CreatePurchaseReturnDraftRequest,
  ReplacePurchaseReturnDraftRequest } from '../../../shared/contracts/purchase-returns'
import type { PurchaseReturnActor } from './purchase-returns.permission-definitions'
import { calculatePurchaseReturnTotals, assertPurchaseReturnDraft } from './purchase-returns.policies'
import { verifyPurchaseReturnSource, resolvePurchaseReturnDraftLines } from
  './purchase-returns.eligibility'
import { writeDraftPurchaseReturnLines } from './purchase-returns.draft.lines'
import { fingerprintPurchaseReturnLines, resolvedReturnLinesDigest,
  appendPurchaseReturnDraftAudit } from './purchase-returns.audit'
import { purchaseReturnRecord } from './purchase-returns.data'

async function allocateReturnCode(tx: Prisma.TransactionClient, actor: PurchaseReturnActor,
  input: CreatePurchaseReturnDraftRequest): Promise<string> {
  const rows = await tx.$queryRaw<{ maximum: string }[]>(Prisma.sql`
    SELECT CAST(COALESCE(MAX(CAST(substr(returnCode, 4) AS INTEGER)), 0) AS TEXT) AS maximum
    FROM PurchaseReturn
    WHERE tenantId = ${actor.tenantId} AND legalEntityId = ${input.legalEntityId}
      AND branchId = ${input.branchId} AND returnCode GLOB 'PR-*'
      AND length(substr(returnCode, 4)) BETWEEN 1 AND 12
      AND substr(returnCode, 4) NOT GLOB '*[^0-9]*'
  `)
  const maximum = rows[0]?.maximum
  if (typeof maximum !== 'string' || !/^\d{1,12}$/.test(maximum)) throw new RpcFault('CONFLICT')
  const next = BigInt(maximum) + 1n
  if (next > 999999999999n) throw new RpcFault('CONFLICT')
  return `PR-${next.toString().padStart(6, '0')}`
}

export async function createPurchaseReturnDraft(
  tx: Prisma.TransactionClient, actor: PurchaseReturnActor,
  input: CreatePurchaseReturnDraftRequest, sensitiveRead: boolean
) {
  const existing = await tx.purchaseReturn.findFirst({ where: {
    tenantId: actor.tenantId, branchId: input.branchId,
    idempotencyKey: input.idempotencyKey
  }, include: { lines: { take: 101 } } })
  if (existing) {
    if (existing.legalEntityId !== input.legalEntityId ||
      existing.originalPurchaseInvoiceId !== input.originalPurchaseInvoiceId ||
      existing.createdById !== actor.userId || existing.status !== 'DRAFT' ||
      existing.version !== 1 || existing.reason !== input.reason ||
      existing.description !== (input.description ?? null) ||
      existing.expectedLineCount !== existing.lines.length || existing.postedLineCount !== 0 ||
      existing.lines.length !== input.lines.length ||
      existing.lines.some((line) => line.status !== 'DRAFT' || line.tenantId !== actor.tenantId ||
        line.legalEntityId !== input.legalEntityId || line.branchId !== input.branchId ||
        line.purchaseReturnId !== existing.id || line.originalPurchaseInvoiceId !== existing.originalPurchaseInvoiceId ||
        line.postedAt !== null || line.reversedAt !== null)) throw new RpcFault('CONFLICT')
    const mapped = new Map(existing.lines.map((line) => [line.lineKey, line]))
    for (const source of input.lines) {
      const line = mapped.get(source.lineKey)
      if (!line || line.originalPurchaseInvoiceLineId !== source.originalPurchaseInvoiceLineId ||
        line.returnedQuantityScaled.toString() !== source.returnedQuantityScaled ||
        line.reason !== source.reason || line.disposition !== source.disposition) {
        throw new RpcFault('CONFLICT')
      }
    }
    await verifyPurchaseReturnSource(tx, actor, input.legalEntityId, input.branchId,
      input.originalPurchaseInvoiceId, sensitiveRead)
    return purchaseReturnRecord(existing)
  }
  const { invoice, supplierName } = await verifyPurchaseReturnSource(
    tx, actor, input.legalEntityId, input.branchId,
    input.originalPurchaseInvoiceId, sensitiveRead
  )
  const lines = await resolvePurchaseReturnDraftLines(tx, actor, invoice, input.lines, null)
  const totals = calculatePurchaseReturnTotals(lines)
  const created = await tx.purchaseReturn.create({ data: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, supplierPartyId: invoice.supplierPartyId,
    originalPurchaseInvoiceId: invoice.id, returnCode: await allocateReturnCode(tx, actor, input),
    status: 'DRAFT', reason: input.reason,
    description: input.description ?? null,
    supplierNameSnapshot: supplierName,
    currencyTotalsSnapshot: totals.map((item) => ({ ...item })),
    requiresApproval: true, requiresStockIssue: true, allowPartialReturn: true,
    expectedLineCount: lines.length, postedLineCount: 0,
    idempotencyKey: input.idempotencyKey,
    createdById: actor.userId, updatedById: actor.userId,
    originDeviceId: actor.deviceId
  } })
  await writeDraftPurchaseReturnLines(tx, actor, {
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    returnId: created.id, originalInvoiceId: invoice.id
  }, lines)
  const after = await tx.purchaseReturn.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: created.id
  }, include: { lines: { take: 101 } } })
  if (!after || after.lines.length !== lines.length) throw new RpcFault('CONFLICT')
  await appendPurchaseReturnDraftAudit(tx, actor, {
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    actionCode: 'PURCHASE_RETURN_CREATE_DRAFT',
    originalInvoiceId: invoice.id, before: null,
    after: { id: created.id, status: 'DRAFT', version: 1,
      expectedLineCount: lines.length },
    beforeLinesDigest: null, afterLinesDigest: resolvedReturnLinesDigest(lines)
  })
  return purchaseReturnRecord(after)
}

export async function replacePurchaseReturnDraft(
  tx: Prisma.TransactionClient, actor: PurchaseReturnActor,
  input: ReplacePurchaseReturnDraftRequest, sensitiveRead: boolean
) {
  const before = await tx.purchaseReturn.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: input.returnId
  }, include: { lines: { take: 101 } } })
  if (!before) throw new RpcFault('INVALID_REQUEST')
  assertPurchaseReturnDraft(before.status, before.version, input.version)
  if (before.expectedLineCount !== before.lines.length ||
    before.lines.length > 100 || before.postedLineCount !== 0 || before.lines.some((line) =>
      line.status !== 'DRAFT' || line.tenantId !== actor.tenantId || line.legalEntityId !== input.legalEntityId ||
      line.branchId !== input.branchId || line.purchaseReturnId !== before.id ||
      line.originalPurchaseInvoiceId !== before.originalPurchaseInvoiceId || line.postedAt !== null || line.reversedAt !== null)) {
    throw new RpcFault('CONFLICT')
  }
  const { invoice } = await verifyPurchaseReturnSource(
    tx, actor, input.legalEntityId, input.branchId,
    before.originalPurchaseInvoiceId, sensitiveRead
  )
  if (invoice.supplierPartyId !== before.supplierPartyId) throw new RpcFault('CONFLICT')
  const lines = await resolvePurchaseReturnDraftLines(tx, actor, invoice,
    input.lines, before.id)
  const totals = calculatePurchaseReturnTotals(lines)
  const changed = await tx.purchaseReturn.updateMany({ where: {
    id: before.id, tenantId: actor.tenantId,
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    status: 'DRAFT', version: input.version, postedLineCount: 0
  }, data: {
    reason: input.reason, description: input.description ?? null,
    currencyTotalsSnapshot: totals.map((item) => ({ ...item })),
    expectedLineCount: lines.length,
    updatedById: actor.userId, version: { increment: 1 }
  } })
  if (changed.count !== 1) throw new RpcFault('CONFLICT')
  const deleted = await tx.purchaseReturnLine.deleteMany({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, purchaseReturnId: before.id, status: 'DRAFT',
    OR: before.lines.map(line => ({ id: line.id, version: line.version }))
  } })
  if (deleted.count !== before.lines.length) throw new RpcFault('CONFLICT')
  await writeDraftPurchaseReturnLines(tx, actor, {
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    returnId: before.id, originalInvoiceId: invoice.id
  }, lines)
  const after = await tx.purchaseReturn.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: before.id
  }, include: { lines: { take: 101 } } })
  if (!after || after.lines.length !== lines.length) throw new RpcFault('CONFLICT')
  await appendPurchaseReturnDraftAudit(tx, actor, {
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    actionCode: 'PURCHASE_RETURN_REPLACE_DRAFT',
    originalInvoiceId: invoice.id,
    before: { id: before.id, status: before.status, version: before.version,
      expectedLineCount: before.expectedLineCount },
    after: { id: after.id, status: after.status, version: after.version,
      expectedLineCount: after.expectedLineCount },
    beforeLinesDigest: fingerprintPurchaseReturnLines(before.lines),
    afterLinesDigest: resolvedReturnLinesDigest(lines)
  })
  return purchaseReturnRecord(after)
}
