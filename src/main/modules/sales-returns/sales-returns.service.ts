import { isCurrencyCode } from '../../../shared/contracts/money'
// src/main/modules/sales-returns/sales-returns.service.ts
import { createHash } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isSalesReturnCreateRequest, isSalesReturnIdRequest,
  isSalesReturnListRequest } from '../../../shared/contracts/sales/sales-returns/sales-returns'
import type { SalesReturnCreateRequest, SalesReturnIdRequest, SalesReturnListRequest,
  SalesReturnDraftRecord, SalesReturnDraftListResult, SalesReturnReasonCode } from
  '../../../shared/contracts/sales/sales-returns/sales-returns'
import { inspectSalesReturnHistory } from './sales-returns.history'
import { authorizeSalesReturn } from './sales-returns.access'
import { appendSalesReturnDraftAudit } from './sales-returns.audit'
import { verifySalesScope, verifySalesCustomer } from '../sales/sales.orders.eligibility'

import { verifyPostedSalesJournal } from '../sales/sales.invoices.posting'

const LIMIT = 9223372036854775807n

type FullReturn = Prisma.SalesReturnGetPayload<{ include: { lines: true } }>
function errorMap(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002' || error.code === 'P2034') throw new RpcFault('CONFLICT')
    if (error.code === 'P2003' || error.code === 'P2025') throw new RpcFault('INVALID_REQUEST')
  }
  throw error
}
function record(row: FullReturn): SalesReturnDraftRecord {
  const sorted = [...row.lines].sort((a, b) => a.lineNumber - b.lineNumber)
  if ((row.status !== 'DRAFT' && row.status !== 'POSTED') || row.expectedLineCount !== row.lines.length ||
    row.lines.length < 1 || row.lines.length > 100 ||
    sorted.some(l => l.status !== row.status || (l.disposition !== 'QUARANTINE' && l.disposition !== 'RESTOCK') ||
      (row.status === 'POSTED' && (l.disposition !== 'RESTOCK' || !l.postedAt)) ||
      l.currencyCode !== sorted[0].currencyCode)) throw new RpcFault('CONFLICT')
  const currency = sorted[0].currencyCode
  if (!isCurrencyCode(currency)) throw new RpcFault('CONFLICT')
  const gross = sorted.reduce((n, line) => n + line.grossAmountMinor, 0n)
  const tax = sorted.reduce((n, line) => n + line.taxMinor, 0n)
  const total = sorted.reduce((n, line) => n + line.lineTotalMinor, 0n)
  if (gross < 0n || gross > LIMIT || tax < 0n || tax > LIMIT ||
    total < 0n || total > LIMIT) throw new RpcFault('CONFLICT')
  return {
    id: row.id, legalEntityId: row.legalEntityId, branchId: row.branchId,
    originalSalesInvoiceId: row.originalSalesInvoiceId, returnCode: row.returnCode,
    status: row.status, customerName: row.customerNameSnapshot, reason: row.reason as SalesReturnReasonCode, version: row.version,
    expectedLineCount: row.expectedLineCount, currencyCode: currency,
    grossAmountMinor: gross.toString(), taxAmountMinor: tax.toString(),
    totalAmountMinor: total.toString(), stockPostingEnabled: false,
    refundPostingEnabled: false, taxReviewRequired: row.status === 'DRAFT', approvalRequired: row.status === 'DRAFT',
    lines: sorted.map(line => ({
      id: line.id, originalSalesInvoiceLineId: line.originalSalesInvoiceLineId,
      productId: line.productId, productVariantId: line.productVariantId,
      currencyCode: line.currencyCode,
      returnedQuantityScaled: line.returnedQuantityScaled.toString(),
      returnedBaseQuantityScaled: line.returnedBaseQuantityScaled.toString(),
      grossAmountMinor: line.grossAmountMinor.toString(),
      discountMinor: line.discountMinor.toString(),
      taxableAmountMinor: line.taxableAmountMinor.toString(),
      taxMinor: line.taxMinor.toString(),
      lineTotalMinor: line.lineTotalMinor.toString(),
      disposition: line.disposition === 'RESTOCK' ? 'RESTOCK' : 'QUARANTINE',
      productName: line.productNameSnapshot, unitName: line.unitNameSnapshot ?? line.unitCodeSnapshot ?? '',
      quantityScale: line.quantityScale, inspected: line.inspectedAt !== null
    }))
  }
}
function sourceSignature(input: SalesReturnCreateRequest, format: 'operation' | 'content' | 'legacy' = 'operation'): string {
  const stable = [...input.lines].sort((a, b) =>
    a.originalSalesInvoiceLineId.localeCompare(b.originalSalesInvoiceLineId))
  return createHash('sha256').update(JSON.stringify({
    invoiceId: input.originalSalesInvoiceId, ...(format === 'legacy' ? { returnCode: input.returnCode } : {}),
    ...(format === 'operation' ? { operationId: input.idempotencyKey } : {}),
    reason: input.reason, lines: stable
  })).digest('hex')
}
function prorate(amount: bigint, quantity: bigint, original: bigint): bigint {
  if (amount < 0n || amount > LIMIT || original <= 0n || quantity <= 0n ||
    quantity > original || amount * quantity % original !== 0n) {
    throw new RpcFault('CONFLICT')
  }
  const result = amount * quantity / original
  if (result < 0n || result > LIMIT) throw new RpcFault('CONFLICT')
  return result
}
export const salesReturnsService = {
  async get(context: RpcContext, input: SalesReturnIdRequest): Promise<SalesReturnDraftRecord> {
    if (!isSalesReturnIdRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesReturn(context, input, false)
    const db = await connectDatabase()
    await db.$transaction(tx => verifySalesScope(tx, actor, input.legalEntityId, input.branchId))
    const row = await db.salesReturn.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, id: input.salesReturnId
    }, include: { lines: true } })
    if (!row) throw new RpcFault('INVALID_REQUEST')
    return record(row)
  },
  async list(context: RpcContext, input: SalesReturnListRequest): Promise<SalesReturnDraftListResult> {
    if (!isSalesReturnListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesReturn(context, input, false)
    const db = await connectDatabase()
    await db.$transaction(tx => verifySalesScope(tx, actor, input.legalEntityId, input.branchId))
    const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, status: { in: ['DRAFT', 'POSTED'] as ('DRAFT' | 'POSTED')[] },
      ...(input.originalSalesInvoiceId ? { originalSalesInvoiceId: input.originalSalesInvoiceId } : {}) }
    const [rows, total] = await Promise.all([
      db.salesReturn.findMany({ where, include: { lines: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize }),
      db.salesReturn.count({ where })
    ])
    return { items: rows.map(row => {
      const { lines, ...summary } = record(row)
      void lines
      return summary
    }), page: input.page, pageSize: input.pageSize, total }
  },
  async create(context: RpcContext, input: SalesReturnCreateRequest): Promise<SalesReturnDraftRecord> {
    if (!isSalesReturnCreateRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesReturn(context, input, true)
    const db = await connectDatabase()
    const digest = sourceSignature(input)
    const contentDigest = sourceSignature(input, 'content')
    const legacyDigest = sourceSignature(input, 'legacy')
    try {
      return await db.$transaction(async (tx) => {
        await verifySalesScope(tx, actor, input.legalEntityId, input.branchId)
        const replay = await tx.salesReturn.findFirst({ where: {
          tenantId: actor.tenantId, branchId: input.branchId,
          idempotencyKey: input.idempotencyKey
        }, include: { lines: true } })
        if (replay) {
          if (replay.legalEntityId !== input.legalEntityId ||
            replay.originalSalesInvoiceId !== input.originalSalesInvoiceId ||
            (replay.sourceEventId !== digest && replay.sourceEventId !== contentDigest && replay.sourceEventId !== legacyDigest) || replay.createdById !== actor.userId ||
            replay.originDeviceId !== actor.deviceId || replay.status !== 'DRAFT') {
            throw new RpcFault('CONFLICT')
          }
          if (replay.customerPartyId) await verifySalesCustomer(tx, actor, replay.customerPartyId, true)
          return record(replay)
        }
        const alreadyActive = await inspectSalesReturnHistory(tx, {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, originalSalesInvoiceId: input.originalSalesInvoiceId
        })
        if (alreadyActive.pending || alreadyActive.posted.length>=200) throw new RpcFault('CONFLICT')
        const invoice = await tx.salesInvoice.findFirst({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, id: input.originalSalesInvoiceId,
          status: 'POSTED'
        }, include: { lines: true, currencyTotals: true } })
        if (!invoice || !invoice.postedAt || !invoice.postedById ||
          !invoice.customerPartyId || invoice.expectedLineCount === 0 ||
          invoice.expectedLineCount !== invoice.lines.length ||
          invoice.postedLineCount !== invoice.lines.length ||
          invoice.currencyTotals.length !== 1 ||
          !invoice.currencyTotals[0].isFinalized ||
          !isCurrencyCode(invoice.currencyTotals[0].currencyCode) ||
          invoice.lines.some(l => l.status !== 'POSTED' ||
            l.currencyCode !== invoice.currencyTotals[0].currencyCode)) {
          throw new RpcFault('CONFLICT')
        }
        if (!await verifyPostedSalesJournal(tx, actor, invoice)) throw new RpcFault('CONFLICT')
        const customer = await verifySalesCustomer(tx, actor, invoice.customerPartyId, true)
        const wanted = new Map(input.lines.map(line => [line.originalSalesInvoiceLineId, line]))
        if (wanted.size !== input.lines.length) throw new RpcFault('INVALID_PAYLOAD')
        const sources = invoice.lines.filter(line => wanted.has(line.id))
        if (sources.length !== wanted.size) throw new RpcFault('INVALID_REQUEST')
        const noteIds=[...new Set(sources.flatMap(line=>line.deliveryNoteId?[line.deliveryNoteId]:[]))]
        const deliveries=await tx.deliveryNote.findMany({where:{tenantId:actor.tenantId,legalEntityId:input.legalEntityId,branchId:input.branchId,id:{in:noteIds},salesOrderId:invoice.salesOrderId,status:'POSTED'},include:{lines:true}})
        if (deliveries.length!==noteIds.length||deliveries.some(note=>!note.postedAt||!note.postedById)) {
          throw new RpcFault('CONFLICT')
        }
        const deliveryLines = new Map(deliveries.flatMap(note=>note.lines.map(line=>[line.id,line] as const)))
        type MovementEvidence = {
          id: string
          eventId: string
          sourceType: string
          sourceDocumentId: string
          sourceLineKey: string
          quantityDeltaScaled: bigint
          baseQuantityDeltaScaled: bigint
        }
        const movementKey = (type: string, documentId: string, lineKey: string): string =>
          JSON.stringify([type, documentId, lineKey])
        const movementSources = sources.map(source => {
          const noteLine = source.deliveryNoteLineId ? deliveryLines.get(source.deliveryNoteLineId) : undefined
          if (!source.requiresStockMovement && (!noteLine || noteLine.deliveryNoteId!==source.deliveryNoteId || noteLine.warehouseId!==source.warehouseId ||
            noteLine.postedQuantityScaled !== source.invoicedQuantityScaled ||
            noteLine.postedBaseQuantityScaled !== source.invoicedBaseQuantityScaled ||
            !noteLine.sourceStockMovementId || !noteLine.sourceStockMovementEventId)) {
            throw new RpcFault('CONFLICT')
          }
          const sourceType = source.requiresStockMovement ? 'SALES_INVOICE' : 'DELIVERY_NOTE'
          const sourceDocumentId = source.requiresStockMovement ? invoice.id : noteLine?.deliveryNoteId
          const sourceLineKey = source.requiresStockMovement ? source.lineKey : noteLine?.lineKey
          if (!sourceDocumentId || !sourceLineKey) throw new RpcFault('CONFLICT')
          return { source, noteLine, sourceType, sourceDocumentId, sourceLineKey }
        })
        const movementRows = await tx.stockMovement.findMany({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, movementType: 'SALES_ISSUE',
          OR: movementSources.map(row => ({
            sourceType: row.sourceType as 'SALES_INVOICE' | 'DELIVERY_NOTE',
            sourceDocumentId: row.sourceDocumentId, sourceLineKey: row.sourceLineKey
          }))
        }, select: {
          id: true, eventId: true, sourceType: true, sourceDocumentId: true,
          sourceLineKey: true, quantityDeltaScaled: true, baseQuantityDeltaScaled: true
        } })
        const movements = new Map<string, MovementEvidence[]>()
        for (const movement of movementRows) {
          const key = movementKey(movement.sourceType, movement.sourceDocumentId, movement.sourceLineKey)
          const entries = movements.get(key) ?? []
          entries.push(movement)
          movements.set(key, entries)
        }
        for (const row of movementSources) {
          const evidence = movements.get(movementKey(row.sourceType, row.sourceDocumentId,
            row.sourceLineKey)) ?? []
          if (evidence.length !== 1 ||
            evidence[0].quantityDeltaScaled !== -row.source.invoicedQuantityScaled ||
            evidence[0].baseQuantityDeltaScaled !== -row.source.invoicedBaseQuantityScaled ||
            (row.noteLine && (evidence[0].id !== row.noteLine.sourceStockMovementId ||
              evidence[0].eventId !== row.noteLine.sourceStockMovementEventId))) {
            throw new RpcFault('CONFLICT')
          }
        }
        const histories = await tx.salesReturnLine.findMany({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, originalSalesInvoiceId: invoice.id,
          originalSalesInvoiceLineId: { in: sources.map(line => line.id) }
        }, include: { salesReturn: { select: { status: true } } } })
        const quantitiesByLine = new Map<string, {posted: bigint; pending: bigint}>()
        for (const history of histories) {
          const status = history.salesReturn.status
          if (status !== 'POSTED' && status !== 'DRAFT' &&
            status !== 'PENDING_APPROVAL' && status !== 'APPROVED') continue
          const current = quantitiesByLine.get(history.originalSalesInvoiceLineId) ??
            { posted: 0n, pending: 0n }
          if (status === 'POSTED') current.posted += history.returnedQuantityScaled
          else current.pending += history.returnedQuantityScaled
          quantitiesByLine.set(history.originalSalesInvoiceLineId, current)
        }
        const lines = [] as {
          source: (typeof sources)[number]; quantity: bigint; base: bigint;
          gross: bigint; discount: bigint; taxable: bigint; tax: bigint; total: bigint
        }[]
        for (const source of sources) {
          const requested = wanted.get(source.id)
          if (!requested || source.invoicedQuantityScaled <= 0n ||
            source.invoicedBaseQuantityScaled <= 0n || source.quantityScale < 0 ||
            source.quantityScale > 18 || source.baseQuantityScale < 0 ||
            source.baseQuantityScale > 18 || source.requiresLotTracking ||
            source.requiresSerialTracking || source.requiresExpiryCheck ||
            !source.warehouseId || !source.isStockItem) {
            throw new RpcFault('CONFLICT')
          }
          const quantity = BigInt(requested.returnedQuantityScaled)
          const { posted, pending } = quantitiesByLine.get(source.id) ??
            { posted: 0n, pending: 0n }
          const accounted = source.returnedQuantityScaled > posted ? source.returnedQuantityScaled : posted
          if (accounted < 0n || pending < 0n ||
            accounted + pending + quantity > source.invoicedQuantityScaled) {
            throw new RpcFault('CONFLICT')
          }
          const base = prorate(source.invoicedBaseQuantityScaled, quantity,
            source.invoicedQuantityScaled)
          const gross = prorate(source.grossAmountMinor, quantity, source.invoicedQuantityScaled)
          const discount = prorate(source.discountMinor, quantity, source.invoicedQuantityScaled)
          const taxable = prorate(source.taxableAmountMinor, quantity, source.invoicedQuantityScaled)
          const tax = prorate(source.taxMinor, quantity, source.invoicedQuantityScaled)
          const total = prorate(source.lineTotalMinor, quantity, source.invoicedQuantityScaled)
          if (gross - discount !== taxable || taxable + tax !== total) throw new RpcFault('CONFLICT')
          lines.push({ source, quantity, base, gross, discount, taxable, tax, total })
        }
        const sums = lines.reduce((r, l) => ({
          gross: r.gross + l.gross, discount: r.discount + l.discount,
          taxable: r.taxable + l.taxable, tax: r.tax + l.tax, total: r.total + l.total
        }), { gross: 0n, discount: 0n, taxable: 0n, tax: 0n, total: 0n })
        if (Object.values(sums).some(v => v < 0n || v > LIMIT)) throw new RpcFault('CONFLICT')
        const codes = await tx.$queryRaw<{ maximum: string }[]>(Prisma.sql`
          SELECT CAST(COALESCE(MAX(CAST(substr(returnCode, 5) AS INTEGER)), 0) AS TEXT) AS maximum
          FROM SalesReturn WHERE tenantId = ${actor.tenantId} AND legalEntityId = ${input.legalEntityId}
            AND branchId = ${input.branchId} AND returnCode GLOB 'SRT-*'
            AND length(substr(returnCode, 5)) BETWEEN 1 AND 12
            AND substr(returnCode, 5) NOT GLOB '*[^0-9]*'
        `)
        const maximum = codes[0]?.maximum
        if (typeof maximum !== 'string' || !/^\d{1,12}$/.test(maximum) || BigInt(maximum) >= 999999999999n) throw new RpcFault('CONFLICT')
        const returnCode = `SRT-${(BigInt(maximum) + 1n).toString().padStart(6, '0')}`
        const created = await tx.salesReturn.create({ data: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, originalSalesInvoiceId: invoice.id,
          customerPartyId: invoice.customerPartyId, returnCode,
          reason: input.reason, status: 'DRAFT', customerNameSnapshot: customer.displayName,
          expectedLineCount: lines.length, requiresApproval: true,
          requiresOriginalInvoice: true, allowPartialReturn: true,
          sourceEventId: digest, idempotencyKey: input.idempotencyKey,
          currencyTotalsSnapshot: [{ currencyCode: invoice.currencyTotals[0].currencyCode,
            grossAmountMinor: sums.gross.toString(), discountMinor: sums.discount.toString(),
            taxableAmountMinor: sums.taxable.toString(), taxAmountMinor: sums.tax.toString(),
            totalAmountMinor: sums.total.toString(), isFinalized: false }],
          taxSummarySnapshot: { calculationStatus: 'SOURCE_POSTED_RETURN_PENDING',
            finalTaxDetermined: false, requiresIndependentReview: true },
          refundSummarySnapshot: { settlementStatus: 'NOT_POSTED', refundPostingEnabled: false },
          createdById: actor.userId, updatedById: actor.userId,
          originDeviceId: actor.deviceId
        }, select: { id: true } })
        await tx.salesReturnLine.createMany({ data: lines.map((row, index) => {
          const source = row.source
          return {
            tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
            branchId: input.branchId, salesReturnId: created.id,
            originalSalesInvoiceId: invoice.id, originalSalesInvoiceLineId: source.id,
            warehouseId: source.warehouseId, productId: source.productId,
            productVariantId: source.productVariantId, unitId: source.unitId,
            unitOwnerKey: source.unitOwnerKey, currencyCode: source.currencyCode,
            lineKey: source.lineKey, lineNumber: index + 1,
            status: 'DRAFT', reason: input.reason, disposition: 'QUARANTINE',
            condition: 'UNKNOWN', productCodeSnapshot: source.productCodeSnapshot,
            productNameSnapshot: source.productNameSnapshot,
            variantKeySnapshot: source.variantKeySnapshot,
            variantNameSnapshot: source.variantNameSnapshot,
            unitCodeSnapshot: source.unitCodeSnapshot,
            unitNameSnapshot: source.unitNameSnapshot,
            isStockItem: source.isStockItem, requiresStockMovement: false,
            quantityScale: source.quantityScale, baseQuantityScale: source.baseQuantityScale,
            returnedQuantityScaled: row.quantity, returnedBaseQuantityScaled: row.base,
            conversionNumerator: source.conversionNumerator,
            conversionDenominator: source.conversionDenominator,
            originalUnitPriceScaled: source.unitPriceScaled,
            returnUnitPriceScaled: source.unitPriceScaled, unitPriceScale: source.unitPriceScale,
            grossAmountMinor: row.gross, discountMinor: row.discount,
            taxableAmountMinor: row.taxable, taxMinor: row.tax,
            lineTotalMinor: row.total, originalInvoiceCurrencyCode: source.currencyCode,
            taxCategoryCodeSnapshot: source.taxCategoryCodeSnapshot,
            taxRuleCodeSnapshot: source.taxRuleCodeSnapshot,
            taxRateNumeratorSnapshot: source.taxRateNumeratorSnapshot,
            taxRateDenominatorSnapshot: source.taxRateDenominatorSnapshot,
            requiresLotVerification: false, requiresSerialVerification: false,
            qualityInspectionRequired: true, qualityInspectionPassed: null,
            createdById: actor.userId, updatedById: actor.userId,
            originDeviceId: actor.deviceId
          }
        }) })
        await appendSalesReturnDraftAudit(tx, actor, { legalEntityId: input.legalEntityId,
          branchId: input.branchId, returnId: created.id, invoiceId: invoice.id,
          lineCount: lines.length, sourceDigest: digest, totalMinor: sums.total.toString() })
        const saved = await tx.salesReturn.findFirst({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, id: created.id
        }, include: { lines: true } })
        if (!saved) throw new RpcFault('CONFLICT')
        return record(saved)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error) { return errorMap(error) }
  }
}
