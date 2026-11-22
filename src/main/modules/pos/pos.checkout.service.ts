// src\main\modules\pos\pos.checkout.service.ts
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { PosCheckoutPreviewRequest, PosCheckoutCreateRequest,
  PosCheckoutListRequest, PosCheckoutDraftResult, PosCheckoutListResult } from
  '../../../shared/contracts/pos/pos-checkout'
import { isPosCheckoutPreviewRequest, isPosCheckoutCreateRequest,
  isPosCheckoutListRequest } from '../../../shared/contracts/pos/pos-checkout'
import { POS_PERMISSIONS, authorizePos } from './pos.access'
import type { PosActor } from './pos.access'
import { resolvePosCheckout } from './pos.checkout.pricing'
import { requirePosCashSession } from './pos.cash.ledger'
import { authorizeSalesOperation, SALES_PERMISSIONS } from '../sales/sales.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'

function translateError(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002' || error.code === 'P2034') throw new RpcFault('CONFLICT')
    if (error.code === 'P2003' || error.code === 'P2025') throw new RpcFault('INVALID_REQUEST')
  }
  throw error
}
async function permissions(context: RpcContext, scope: {
  legalEntityId: string; branchId: string
}, view: boolean): Promise<PosActor> {
  const actor = await authorizePos(context, view ? POS_PERMISSIONS.SALES_VIEW :
    POS_PERMISSIONS.SALES_MANAGE, scope.legalEntityId, scope.branchId)
  await authorizeSalesOperation(context, view ? SALES_PERMISSIONS.INVOICES_VIEW :
    SALES_PERMISSIONS.INVOICES_MANAGE, scope.legalEntityId, scope.branchId)
  await authorizePartiesOperation(context, PARTIES_PERMISSIONS.VIEW)
  await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
  return actor
}
function result(row: {
  id: string; invoiceCode: string; posSessionId: string | null;
  status: string; version: number; currencyTotals: {
    currencyCode: string; totalAmountMinor: bigint; isFinalized: boolean
  }[]
}): PosCheckoutDraftResult {
  const total = row.currencyTotals[0]
  if (row.status !== 'DRAFT' || !row.posSessionId || row.currencyTotals.length !== 1 ||
    !total || total.isFinalized || (total.currencyCode !== 'AFN' && total.currencyCode !== 'USD')) {
    throw new RpcFault('CONFLICT')
  }
  return { invoiceId: row.id, invoiceCode: row.invoiceCode,
    posSessionId: row.posSessionId, status: 'DRAFT', version: row.version,
    amountMinor: total.totalAmountMinor.toString(), currencyCode: total.currencyCode,
    taxFinalized: false, paymentSettlementEnabled: false }
}
async function audit(tx: Prisma.TransactionClient, actor: PosActor, scope: {
  legalEntityId: string; branchId: string; invoiceId: string; sessionId: string;
  lineCount: number; amount: string; digest: string
}) {
  const chainKey = `pos.checkout.draft.v1:desktop:${actor.deviceId}`
  const originNodeKey = `desktop:${actor.deviceId}`
  const previous = await tx.auditEvent.findFirst({ where: { tenantId: actor.tenantId, chainKey },
    select: { chainSequence: true, eventHash: true }, orderBy: { chainSequence: 'desc' } })
  const chainSequence = (previous?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) throw new RpcFault('CONFLICT')
  const eventId = randomUUID()
  const occurredAt = new Date()
  const snapshot = { status: 'DRAFT', version: 1, posSessionId: scope.sessionId,
    lineCount: scope.lineCount, grossMinor: scope.amount, sourceDigest: scope.digest,
    taxFinalized: false, paymentsPosted: false, stockPosted: false }
  const changedFieldsSnapshot = { names: ['source', 'posSessionId', 'lines', 'currencyTotals', 'status'] }
  const sha = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
  const previousEventHash = previous?.eventHash ?? null
  const envelope = { eventId, tenantId: actor.tenantId, chainKey,
    chainSequence: chainSequence.toString(), previousEventHash,
    actorUserId: actor.userId, resourceId: scope.invoiceId,
    occurredAt: occurredAt.toISOString(), snapshot, changedFieldsSnapshot }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, legalEntityId: scope.legalEntityId,
    branchId: scope.branchId, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId,
    actorKind: 'USER', category: 'BUSINESS_OPERATION', origin: 'DESKTOP',
    outcome: 'SUCCESS', actionCode: 'POS_INVOICE_CREATE_DRAFT',
    resourceType: 'SALES_INVOICE', resourceId: scope.invoiceId,
    resourceLegalEntityId: scope.legalEntityId, resourceBranchId: scope.branchId,
    resourceVersionBefore: null, resourceVersionAfter: 1,
    beforeSnapshot: Prisma.DbNull, afterSnapshot: snapshot, changedFieldsSnapshot,
    hasFieldChanges: true, beforeStateHash: null, afterStateHash: sha(snapshot),
    changeSetHash: sha(changedFieldsSnapshot), containsPersonalData: false,
    containsSensitiveData: false, sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'pos.checkout.draft.v1', payloadRedacted: true,
    payloadOmitted: false, originNodeKey, originDeviceId: actor.deviceId,
    chainKey, chainSequence, previousEventHash, eventHash: sha(envelope),
    hashAlgorithm: 'SHA-256', canonicalizationVersion: 1,
    metadata: { source: 'POS', posted: false }, occurredAt
  }, select: { id: true } })
}
export const posCheckoutService = {
  async preview(context: RpcContext, input: PosCheckoutPreviewRequest) {
    if (!isPosCheckoutPreviewRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await permissions(context, input, true)
    const db = await connectDatabase()
    const source = await resolvePosCheckout(db, actor, input)
    return source.preview
  },
  async list(context: RpcContext, input: PosCheckoutListRequest): Promise<PosCheckoutListResult> {
    if (!isPosCheckoutListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await permissions(context, input, true)
    const db = await connectDatabase()
    const { session } = await requirePosCashSession(db, actor, input)
    const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, posSessionId: session.id, posTerminalId: session.posTerminalId,
      cashierUserId: actor.userId, source: 'POS' as const, status: 'DRAFT' as const,
      originDeviceId: actor.deviceId }
    const [items, total] = await Promise.all([
      db.salesInvoice.findMany({ where, include: { currencyTotals: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize }),
      db.salesInvoice.count({ where })
    ])
    return { items: items.map(result), page: input.page, pageSize: input.pageSize, total }
  },
  async createDraft(context: RpcContext, input: PosCheckoutCreateRequest): Promise<PosCheckoutDraftResult> {
    if (!isPosCheckoutCreateRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await permissions(context, input, false)
    const db = await connectDatabase()
    const digest = createHash('sha256').update(JSON.stringify({
      posSessionId: input.posSessionId, customerPartyId: input.customerPartyId,
      invoiceCode: input.invoiceCode, lines: input.lines
    })).digest('hex')
    try {
      return await db.$transaction(async (tx) => {
        const old = await tx.salesInvoice.findFirst({ where: {
          tenantId: actor.tenantId, branchId: input.branchId, idempotencyKey: input.idempotencyKey
        }, include: { currencyTotals: true } })
        if (old) {
          if (old.legalEntityId !== input.legalEntityId || old.source !== 'POS' ||
            old.status !== 'DRAFT' || old.customerPartyId !== input.customerPartyId ||
            old.posSessionId !== input.posSessionId || old.invoiceCode !== input.invoiceCode ||
            old.sourceKey !== digest || old.cashierUserId !== actor.userId ||
            old.originDeviceId !== actor.deviceId) throw new RpcFault('CONFLICT')
          const { session: owned } = await requirePosCashSession(tx, actor, input)
          if (owned.id !== old.posSessionId || owned.posTerminalId !== old.posTerminalId) {
            throw new RpcFault('ACCESS_DENIED')
          }
          const { verifySalesCustomer } = await import('../sales/sales.orders.eligibility')
          await verifySalesCustomer(tx, actor, input.customerPartyId, true)
          return result(old)
        }
        const source = await resolvePosCheckout(tx, actor, input)
        const session = await tx.posSession.findFirst({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId, branchId: input.branchId,
          id: input.posSessionId, status: 'OPEN', cashierUserId: actor.userId,
          originDeviceId: actor.deviceId, isOfflineSession: false
        } })
        if (!session || !session.allowNewSales) throw new RpcFault('CONFLICT')
        const now = new Date()
        const invoice = await tx.salesInvoice.create({ data: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, customerPartyId: input.customerPartyId,
          invoiceCode: input.invoiceCode, status: 'DRAFT', source: 'POS', type: 'POS',
          posSessionId: session.id, posTerminalId: session.posTerminalId,
          cashierUserId: actor.userId, customerCodeSnapshot: source.customer.code,
          customerNameSnapshot: source.customer.displayName, invoiceDate: now,
          requiresApproval: true, requiresCreditCheck: true, creditCheckPassed: null,
          isTaxIncluded: false, isSystemGenerated: true,
          expectedLineCount: source.priced.length, currencyTotalCount: 1,
          taxSummarySnapshot: { calculationStatus: 'PENDING', finalTaxDetermined: false,
            source: 'POS_CHECKOUT_DRAFT_V1' },
          currencyTotalsSnapshot: [{ currencyCode: source.preview.currencyCode,
            grossAmountMinor: source.preview.grossAmountMinor,
            taxAmountMinor: '0', totalAmountMinor: source.preview.grossAmountMinor,
            isFinalized: false }], sourceKey: digest, idempotencyKey: input.idempotencyKey,
          createdById: actor.userId, updatedById: actor.userId,
          originDeviceId: actor.deviceId
        }, select: { id: true } })
        for (const [index, row] of source.priced.entries()) {
          await tx.salesInvoiceLine.create({ data: {
            tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
            branchId: input.branchId, salesInvoiceId: invoice.id,
            warehouseId: source.preview.warehouseId,
            productId: row.input.productId, productVariantId: row.input.productVariantId,
            unitId: row.input.unitId, unitOwnerKey: row.unitOwnerKey,
            currencyCode: source.preview.currencyCode, lineKey: row.input.lineKey,
            lineNumber: index + 1, status: 'DRAFT',
            productCodeSnapshot: row.productCode, productNameSnapshot: row.productName,
            variantKeySnapshot: row.variantKey, variantNameSnapshot: row.variantName,
            unitCodeSnapshot: row.unitCode, unitNameSnapshot: row.unitName,
            isStockItem: true, requiresStockMovement: true, isTaxIncluded: false,
            quantityScale: row.input.quantityScale, baseQuantityScale: row.input.baseQuantityScale,
            invoicedQuantityScaled: BigInt(row.input.orderedQuantityScaled),
            invoicedBaseQuantityScaled: row.orderedBaseQuantityScaled,
            conversionNumerator: BigInt(row.input.conversionNumerator),
            conversionDenominator: BigInt(row.input.conversionDenominator),
            unitPriceScaled: row.unitPriceScaled, unitPriceScale: row.unitPriceScale,
            grossAmountMinor: row.grossAmountMinor, discountMinor: 0n,
            taxableAmountMinor: row.grossAmountMinor, taxMinor: 0n,
            lineTotalMinor: row.grossAmountMinor, priceSourceReference: 'pricing.price-list.v1',
            priceListItemIdSnapshot: row.priceListItemId,
            requiresLotTracking: false, requiresSerialTracking: false,
            requiresExpiryCheck: false, createdById: actor.userId,
            updatedById: actor.userId, originDeviceId: actor.deviceId
          } })
        }
        const total = BigInt(source.preview.grossAmountMinor)
        await tx.salesInvoiceCurrencyTotal.create({ data: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, salesInvoiceId: invoice.id,
          currencyCode: source.preview.currencyCode, lineCount: source.priced.length,
          grossAmountMinor: total, taxableAmountMinor: total, totalAmountMinor: total,
          taxAmountMinor: 0n, isFinalized: false
        } })
        await audit(tx, actor, { legalEntityId: input.legalEntityId,
          branchId: input.branchId, invoiceId: invoice.id, sessionId: session.id,
          lineCount: source.priced.length, amount: total.toString(), digest })
        return { invoiceId: invoice.id, invoiceCode: input.invoiceCode,
          posSessionId: session.id, status: 'DRAFT' as const, version: 1,
          amountMinor: total.toString(), currencyCode: source.preview.currencyCode,
          taxFinalized: false as const, paymentSettlementEnabled: false as const }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error) { return translateError(error) }
  }
}
