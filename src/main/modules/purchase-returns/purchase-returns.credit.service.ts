// src\main\modules\purchase-returns\purchase-returns.credit.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isPurchaseReturnCreditReadinessRequest } from
  '../../../shared/contracts/purchase-return-credit-readiness'
import type { PurchaseReturnCreditReadinessRequest,
  PurchaseReturnCreditReadinessResult, PurchaseReturnCreditBlocker } from
  '../../../shared/contracts/purchase-return-credit-readiness'
import { authorizePurchaseReturnOperation, PURCHASE_RETURN_PERMISSIONS } from
  './purchase-returns.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from
  '../parties/parties.permissions'
import { verifyPurchaseOrderScope, verifyPurchaseSupplier } from
  '../purchasing/purchasing.orders.eligibility'
import { invoiceCurrencyTotals } from '../purchasing/purchasing.invoices.data'
import { purchaseReturnCurrencyTotals } from './purchase-returns.data'
import { inspectSupplierPayableAccount } from './purchase-returns.credit.accounts'
import { verifyOriginalInvoicePayableJournal } from './purchase-returns.credit.ledger'
import { verifyPostedPurchaseReturnStockEvidence } from './purchase-returns.credit.integrity'

async function mayReadSensitiveSuppliers(context: RpcContext): Promise<boolean> {
  try {
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

export const purchaseReturnCreditService = {
  async checkReadiness(context: RpcContext, request: PurchaseReturnCreditReadinessRequest):
    Promise<PurchaseReturnCreditReadinessResult> {
    if (!isPurchaseReturnCreditReadinessRequest(request)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }
    const actor = await authorizePurchaseReturnOperation(context,
      PURCHASE_RETURN_PERMISSIONS.INTEGRITY_VIEW,
      request.legalEntityId, request.branchId)
    const sensitiveRead = await mayReadSensitiveSuppliers(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx) => {
        await verifyPurchaseOrderScope(tx, actor, request.legalEntityId, request.branchId)
        const document = await tx.purchaseReturn.findFirst({ where: {
          tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
          branchId: request.branchId, id: request.returnId
        }, include: { lines: true } })
        if (!document) throw new RpcFault('INVALID_REQUEST')
        await verifyPurchaseSupplier(tx, actor, document.supplierPartyId, sensitiveRead)
        const invoice = await tx.purchaseInvoice.findFirst({ where: {
          tenantId: actor.tenantId, legalEntityId: document.legalEntityId,
          branchId: document.branchId, id: document.originalPurchaseInvoiceId,
          supplierPartyId: document.supplierPartyId
        }, select: { id: true, status: true, postedAt: true,
          postedLineCount: true, expectedLineCount: true,
          currencyTotalsSnapshot: true } })
        if (!invoice) throw new RpcFault('CONFLICT')
        const sourceInvoicePosted = invoice.status === 'POSTED' &&
          invoice.postedAt !== null && invoice.expectedLineCount > 0 &&
          invoice.expectedLineCount === invoice.postedLineCount
        const invoiceTotals = invoiceCurrencyTotals(invoice.currencyTotalsSnapshot)
        const returnTotals = purchaseReturnCurrencyTotals(document.currencyTotalsSnapshot)
        const stockPostingVerified = await verifyPostedPurchaseReturnStockEvidence(tx, document)
        const currencyRows: Array<PurchaseReturnCreditReadinessResult['currencies'][number]> = []
        for (const total of returnTotals) {
          const payable = await inspectSupplierPayableAccount(tx, {
            tenantId: actor.tenantId, legalEntityId: document.legalEntityId,
            supplierPartyId: document.supplierPartyId
          }, total.currencyCode)
          const invoiceTotal = invoiceTotals.find((row) => row.currencyCode === total.currencyCode)
          const journalVerified = sourceInvoicePosted && invoiceTotal !== undefined &&
            BigInt(total.totalMinor) <= BigInt(invoiceTotal.totalMinor) &&
            await verifyOriginalInvoicePayableJournal(tx, {
              tenantId: actor.tenantId, legalEntityId: document.legalEntityId,
              branchId: document.branchId,
              originalPurchaseInvoiceId: document.originalPurchaseInvoiceId
            }, total.currencyCode, payable.partyAccountId,
            BigInt(invoiceTotal.totalMinor))
          currencyRows.push({ currencyCode: total.currencyCode,
            returnTotalMinor: total.totalMinor,
            supplierPayableAccountReady: payable.ready,
            sourceInvoiceJournalVerified: journalVerified })
        }
        const blockers: PurchaseReturnCreditBlocker[] = []
        if (document.status !== 'POSTED') blockers.push('RETURN_NOT_POSTED')
        if (!sourceInvoicePosted) blockers.push('SOURCE_INVOICE_NOT_POSTED')
        if (!stockPostingVerified) blockers.push('RETURN_STOCK_LEDGER_MISMATCH')
        if (currencyRows.some((row) => !row.supplierPayableAccountReady)) {
          blockers.push('PAYABLE_ACCOUNT_UNAVAILABLE')
        }
        if (currencyRows.some((row) => !row.sourceInvoiceJournalVerified)) {
          blockers.push('SOURCE_INVOICE_JOURNAL_UNVERIFIED')
        }
        blockers.push('ACCOUNTING_MODULE_PENDING')
        return { returnId: document.id, version: document.version,
          status: document.status, originalPurchaseInvoiceId: document.originalPurchaseInvoiceId,
          sourceInvoicePosted, stockPostingVerified,
          financialPostingEnabled: false as const, creditApplied: false as const,
          currencies: currencyRows, blockers }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) {
      if (error instanceof RpcFault) throw error
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (['P2002', 'P2034'].includes(error.code)) throw new RpcFault('CONFLICT')
        if (['P2003', 'P2025'].includes(error.code)) throw new RpcFault('INVALID_REQUEST')
      }
      throw error
    }
  }
}
