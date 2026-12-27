import { isCurrencyCode } from '../../../shared/contracts/money'
// src\main\modules\sales-returns\sales-returns.readiness.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from
  '../inventory/inventory.permission-definitions'
import { isSalesReturnReadinessRequest } from
  '../../../shared/contracts/sales/sales-returns/sales-return-readiness'
import type { SalesReturnReadinessRequest, SalesReturnReadinessResult } from
  '../../../shared/contracts/sales/sales-returns/sales-return-readiness'
import { authorizeSalesReturn, SALES_RETURNS_PERMISSIONS } from './sales-returns.access'
import { verifySalesScope, verifySalesCustomer } from '../sales/sales.orders.eligibility'

const MAX = 9223372036854775807n
const safe = (value: bigint): boolean => value >= 0n && value <= MAX
export const salesReturnReadinessService = {
  async inspect(context: RpcContext,
    input: SalesReturnReadinessRequest): Promise<SalesReturnReadinessResult> {
    if (!isSalesReturnReadinessRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesReturn(context, input, false)
    await authorizeFeatureOperation(context, SALES_RETURNS_PERMISSIONS.REFUND,
      { scope: 'BRANCH', legalEntityId: input.legalEntityId, branchId: input.branchId })
    await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.MOVEMENTS_VIEW,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await verifySalesScope(tx, actor, input.legalEntityId, input.branchId)
      const scope = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId }
      const ret = await tx.salesReturn.findFirst({ where: {
        ...scope, id: input.salesReturnId
      }, include: { lines: true } })
      if (!ret || !ret.customerPartyId || ret.expectedLineCount < 1 ||
        ret.expectedLineCount > 100 || ret.lines.length !== ret.expectedLineCount) {
        throw new RpcFault('INVALID_REQUEST')
      }
      await verifySalesCustomer(tx, actor, ret.customerPartyId, true)
      const invoice = await tx.salesInvoice.findFirst({ where: {
        ...scope, id: ret.originalSalesInvoiceId
      }, include: { lines: true, currencyTotals: true } })
      if (!invoice) throw new RpcFault('CONFLICT')
      const currency = invoice.currencyTotals.length === 1 ?
        invoice.currencyTotals[0].currencyCode : null
      if (!isCurrencyCode(currency)) throw new RpcFault('CONFLICT')
      const blockers = new Set<string>()
      const sourceInvoicePosted = invoice.status === 'POSTED' && !!invoice.postedById &&
        !!invoice.postedAt && invoice.currencyTotals[0].isFinalized === true &&
        invoice.lines.every(line => line.status === 'POSTED')
      if (!sourceInvoicePosted) blockers.add('SOURCE_INVOICE_NOT_VERIFIED_POSTED')
      if (ret.status !== 'POSTED') blockers.add('RETURN_NOT_FINANCIALLY_POSTED')
      if (ret.requiresApproval && (!ret.approvedAt || !ret.approvedById ||
        !ret.approvalReference)) blockers.add('RETURN_APPROVAL_REQUIRED')
      const invoiceLines = new Map(invoice.lines.map(line => [line.id, line]))
      const hasValidReturnLines = ret.lines.every(line => {
        const original = invoiceLines.get(line.originalSalesInvoiceLineId)
        return !!original && line.originalSalesInvoiceId === invoice.id &&
          line.currencyCode === currency && original.currencyCode === currency &&
          line.productId === original.productId &&
          line.productVariantId === original.productVariantId &&
          line.unitId === original.unitId &&
          line.returnedQuantityScaled > 0n &&
          line.returnedQuantityScaled <= original.invoicedQuantityScaled &&
          line.returnedBaseQuantityScaled > 0n &&
          line.returnedBaseQuantityScaled <= original.invoicedBaseQuantityScaled &&
          safe(line.lineTotalMinor) && safe(line.taxMinor) &&
          safe(line.grossAmountMinor) && safe(line.discountMinor) &&
          safe(line.taxableAmountMinor) &&
          line.grossAmountMinor - line.discountMinor === line.taxableAmountMinor &&
          line.taxableAmountMinor + line.taxMinor === line.lineTotalMinor
      })
      const quantitiesConsistent = hasValidReturnLines && ret.lines.length ===
        new Set(ret.lines.map(line => line.originalSalesInvoiceLineId)).size &&
        ret.postedLineCount <= ret.expectedLineCount
      if (!quantitiesConsistent) blockers.add('RETURN_LINES_INCONSISTENT')
      let total = 0n
      for (const line of ret.lines) total += line.lineTotalMinor
      if (!safe(total)) throw new RpcFault('CONFLICT')
      const sourceAudit = await tx.auditEvent.findFirst({ where: {
        tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId, resourceType: 'SALES_RETURN',
        resourceId: ret.id, actionCode: 'SALES_RETURN_CREATE_DRAFT', outcome: 'SUCCESS'
      }, select: { id: true, eventHash: true } })
      const sourceAuditPresent = !!sourceAudit?.eventHash
      if (!sourceAuditPresent) blockers.add('RETURN_SOURCE_AUDIT_MISSING')
      const postedStocks = await tx.stockMovement.findMany({ where: {
        ...scope, sourceType: 'SALES_RETURN', sourceDocumentId: ret.id
      }, select: { id: true, salesReturnId: true, sourceLineKey: true,
        movementType: true, quantityDeltaScaled: true,
        baseQuantityDeltaScaled: true, productId: true,
        productVariantId: true, unitId: true, warehouseId: true,
        reversesMovementId: true }, take: 201 })
      if (postedStocks.length > 200) throw new RpcFault('CONFLICT')
      let verifiedReceipts = 0
      const stockReceiptsVerified = ret.lines.every(line => {
        const movements = postedStocks.filter(m => m.sourceLineKey === line.lineKey)
        if (line.status === 'POSTED') {
          if (movements.length !== 1) return false
          const m = movements[0]
          if (m.movementType !== 'SALES_RETURN_RECEIPT' || m.salesReturnId !== ret.id ||
            m.reversesMovementId !== null ||
            m.quantityDeltaScaled !== line.restockQuantityScaled ||
            m.baseQuantityDeltaScaled !== line.restockBaseQuantityScaled ||
            m.productId !== line.productId ||
            m.productVariantId !== line.productVariantId ||
            m.unitId !== line.unitId || m.warehouseId !== line.warehouseId) return false
          verifiedReceipts += 1
          return true
        }
        return movements.length === 0
      }) && postedStocks.length === ret.postedLineCount &&
        verifiedReceipts === ret.postedLineCount
      if (!stockReceiptsVerified) blockers.add('RETURN_STOCK_RECEIPT_INCONSISTENT')
      let sourceIssuesVerified = true
      const noteIds=[...new Set(invoice.lines.flatMap(line=>line.deliveryNoteId?[line.deliveryNoteId]:[]))]
      const deliveries=await tx.deliveryNote.findMany({where:{...scope,id:{in:noteIds},salesOrderId:invoice.salesOrderId,status:'POSTED'},include:{lines:true}})
      const byNoteId=new Map(deliveries.map(note=>[note.id,note]))
      for (const line of ret.lines) {
        const source = invoiceLines.get(line.originalSalesInvoiceLineId)
        if (!source) { sourceIssuesVerified = false; continue }
        const delivery=source.deliveryNoteId?byNoteId.get(source.deliveryNoteId):undefined
        const deliveryLine = delivery?.lines.find(row => row.id === source.deliveryNoteLineId && row.warehouseId===source.warehouseId)
        if (!source.requiresStockMovement && (!delivery || !deliveryLine ||
          !deliveryLine.sourceStockMovementId || !deliveryLine.sourceStockMovementEventId)) {
          sourceIssuesVerified = false
          continue
        }
        const issues = await tx.stockMovement.findMany({ where: {
          ...scope, movementType: 'SALES_ISSUE',
          sourceType: source.requiresStockMovement ? 'SALES_INVOICE' : 'DELIVERY_NOTE',
          sourceDocumentId: source.requiresStockMovement ? invoice.id : delivery?.id,
          sourceLineKey: source.requiresStockMovement ? source.lineKey : deliveryLine?.lineKey
        }, select: { id: true, eventId: true, quantityDeltaScaled: true,
          baseQuantityDeltaScaled: true }, take: 2 })
        const reversalCount = issues.length === 1 ? await tx.stockMovement.count({ where: {
          tenantId: actor.tenantId, reversesMovementId: issues[0].id
        } }) : 1
        if (issues.length !== 1 || reversalCount !== 0 ||
          issues[0].quantityDeltaScaled !== -source.invoicedQuantityScaled ||
          issues[0].baseQuantityDeltaScaled !== -source.invoicedBaseQuantityScaled ||
          (deliveryLine && (issues[0].id !== deliveryLine.sourceStockMovementId ||
            issues[0].eventId !== deliveryLine.sourceStockMovementEventId))) {
          sourceIssuesVerified = false
        }
      }
      if (!sourceIssuesVerified) blockers.add('ORIGINAL_STOCK_ISSUE_NOT_VERIFIED')
      const allocations = await tx.paymentAllocation.findMany({ where: {
        ...scope, salesInvoiceId: invoice.id,
        targetType: 'SALES_INVOICE', status: 'POSTED'
      }, include: { payment: true }, take: 501 })
      if (allocations.length > 500) throw new RpcFault('CONFLICT')
      let originalReceipts = 0n
      const originalPaymentIds = new Set<string>()
      for (const a of allocations) {
        if (!safe(a.amountMinor) || a.currencyCode !== currency ||
          a.payment.status !== 'POSTED' || a.payment.direction !== 'RECEIPT' ||
          a.payment.currencyCode !== currency ||
          !a.payment.postedAt || !a.payment.postedById ||
          a.payment.partyId !== ret.customerPartyId) {
          blockers.add('ORIGINAL_PAYMENT_ALLOCATION_INCONSISTENT')
          continue
        }
        originalReceipts += a.kind === 'REVERSE' ? -a.amountMinor : a.amountMinor
        originalPaymentIds.add(a.paymentId)
      }
      if (originalReceipts < 0n || originalReceipts > MAX) {
        blockers.add('ORIGINAL_RECEIPT_BALANCE_INVALID')
        originalReceipts = 0n
      }
      if (originalReceipts < total) blockers.add('ORIGINAL_RECEIPT_INSUFFICIENT')
      if (originalReceipts > invoice.currencyTotals[0].totalAmountMinor) {
        blockers.add('ORIGINAL_RECEIPT_EXCEEDS_INVOICE')
      }
      const refunds = await tx.refund.findMany({ where: {
        ...scope, salesReturnId: ret.id
      }, include: { originalPayment: true, executionPayment: true }, take: 201 })
      if (refunds.length > 200) throw new RpcFault('CONFLICT')
      let postedRefundMinor = 0n
      let postedRefundCount = 0
      const hasInconsistentRefund = refunds.some(refund => {
        if (refund.status !== 'POSTED') return false
        if (refund.currencyCode !== currency || refund.source !== 'SALES_RETURN' ||
          refund.direction !== 'DISBURSEMENT' || refund.amountMinor <= 0n ||
          !refund.postedAt || !refund.postedById ||
          !refund.originalPaymentId || !refund.executionPaymentId ||
          !originalPaymentIds.has(refund.originalPaymentId) ||
          refund.originalPayment?.status !== 'POSTED' ||
          refund.executionPayment?.status !== 'POSTED' ||
          refund.executionPayment.direction !== 'DISBURSEMENT' ||
          refund.executionPayment.currencyCode !== currency ||
          !refund.executionPayment.postedAt || !refund.executionPayment.postedById ||
          refund.partyId !== ret.customerPartyId) return true
        postedRefundMinor += refund.amountMinor
        postedRefundCount += 1
        return false
      })
      if (hasInconsistentRefund || postedRefundMinor > total ||
        postedRefundMinor > originalReceipts || !safe(postedRefundMinor)) {
        blockers.add('POSTED_REFUND_EVIDENCE_INCONSISTENT')
        postedRefundMinor = 0n
        postedRefundCount = 0
      }
      const allRelatedRefunds = originalPaymentIds.size ? await tx.refund.findMany({ where: {
        ...scope, originalPaymentId: { in: [...originalPaymentIds] }, status: 'POSTED'
      }, select: { id: true, originalPaymentId: true, currencyCode: true,
        direction: true, amountMinor: true, postedAt: true, postedById: true }, take: 501 }) : []
      if (allRelatedRefunds.length > 500) throw new RpcFault('CONFLICT')
      let consumedByAllRefunds = 0n
      for (const refund of allRelatedRefunds) {
        if (refund.currencyCode !== currency || refund.direction !== 'DISBURSEMENT' ||
          !refund.originalPaymentId || !originalPaymentIds.has(refund.originalPaymentId) ||
          !refund.postedAt || !refund.postedById || refund.amountMinor <= 0n) {
          blockers.add('ORIGINAL_PAYMENT_REFUND_LEDGER_INCONSISTENT')
        } else consumedByAllRefunds += refund.amountMinor
      }
      if (consumedByAllRefunds > originalReceipts || !safe(consumedByAllRefunds)) {
        blockers.add('ORIGINAL_RECEIPT_REFUND_EXCESS')
      }
      const available = !blockers.has('ORIGINAL_PAYMENT_REFUND_LEDGER_INCONSISTENT') &&
        !blockers.has('ORIGINAL_RECEIPT_REFUND_EXCESS') &&
        !blockers.has('ORIGINAL_RECEIPT_EXCEEDS_INVOICE') &&
        consumedByAllRefunds < originalReceipts ? originalReceipts - consumedByAllRefunds : 0n
      blockers.add('REFUND_SETTLEMENT_AND_APPROVAL_WORKFLOW_PENDING')
      blockers.add('INDEPENDENT_RETURN_TAX_REVIEW_REQUIRED')
      return { salesReturnId: ret.id, originalSalesInvoiceId: invoice.id,
        status: ret.status, version: ret.version, currencyCode: currency,
        returnTotalMinor: total.toString(), postedRefundMinor: postedRefundMinor.toString(),
        postedRefundCount, postedOriginalReceiptMinor: originalReceipts.toString(),
        availableOriginalReceiptMinor: available.toString(),
        stockReceiptLineCount: verifiedReceipts, expectedLineCount: ret.expectedLineCount,
        evidence: { sourceInvoicePosted, returnQuantitiesConsistent: quantitiesConsistent,
          sourceStockIssueVerified: sourceIssuesVerified,
          postedStockReceiptsVerified: stockReceiptsVerified,
          sourceAuditPresent, originalPaymentEvidencePresent: originalPaymentIds.size > 0 },
        canRefundNow: false, actualRefundPostingEnabled: false,
        financialPostingPerformed: false, blockers: [...blockers] }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  }
}
