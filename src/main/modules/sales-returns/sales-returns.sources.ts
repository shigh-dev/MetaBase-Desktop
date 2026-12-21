// src/main/modules/sales-returns/sales-returns.sources.ts
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { inspectSalesReturnHistory } from './sales-returns.history'
import { authorizeSalesReturn } from './sales-returns.access'
import { verifySalesScope, verifySalesCustomer } from '../sales/sales.orders.eligibility'
import { verifyPostedSalesJournal } from '../sales/sales.invoices.posting'
import {
  isSalesReturnSourceQuery, isSalesReturnSourceId, remainingReturnQuantity
} from '../../../shared/contracts/sales/sales-returns/sales-return-sources'
import type {
  SalesReturnSourceQuery, SalesReturnSourceId, SalesReturnSourcePage,
  SalesReturnSourceDetail
} from '../../../shared/contracts/sales/sales-returns/sales-return-sources'

export const salesReturnSourcesService = {
  async list(context: RpcContext, query: SalesReturnSourceQuery): Promise<SalesReturnSourcePage> {
    if (!isSalesReturnSourceQuery(query)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesReturn(context, query, false)
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await verifySalesScope(tx, actor, query.legalEntityId, query.branchId)
      const search = query.search.trim()
      const where = {
        tenantId: actor.tenantId,
        legalEntityId: query.legalEntityId,
        branchId: query.branchId,
        status: 'POSTED' as const,
        postedAt: { not: null },
        source: 'DELIVERY_NOTE' as const,
        ...(search ? { OR: [
          { invoiceCode: { contains: search } },
          { customerNameSnapshot: { contains: search } }
        ] } : {})
      }
      const [rows, total] = await Promise.all([
        tx.salesInvoice.findMany({ where, select: {
          id: true, invoiceCode: true, customerNameSnapshot: true, postedAt: true
        }, orderBy: [{ postedAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        tx.salesInvoice.count({ where })
      ])
      return {
        legalEntityId: query.legalEntityId, branchId: query.branchId,
        page: query.page, pageSize: query.pageSize, total,
        items: rows.map(row => {
          if (!row.postedAt) throw new RpcFault('CONFLICT')
          return {
            id: row.id, invoiceCode: row.invoiceCode,
            customerName: row.customerNameSnapshot, postedAt: row.postedAt.toISOString()
          }
        })
      }
    })
  },
  async get(context: RpcContext, query: SalesReturnSourceId): Promise<SalesReturnSourceDetail> {
    if (!isSalesReturnSourceId(query)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesReturn(context, query, false)
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await verifySalesScope(tx, actor, query.legalEntityId, query.branchId)
      const scope = { tenantId: actor.tenantId,
        legalEntityId: query.legalEntityId, branchId: query.branchId }
      const invoice = await tx.salesInvoice.findFirst({
        where: { ...scope, id: query.invoiceId, status: 'POSTED' },
        include: { lines: true, currencyTotals: true }
      })
      if (!invoice || !invoice.customerPartyId || !invoice.postedAt ||
        invoice.lines.length < 1 || invoice.lines.length > 100 ||
        invoice.expectedLineCount !== invoice.lines.length ||
        invoice.postedLineCount !== invoice.lines.length ||
        !await verifyPostedSalesJournal(tx, actor, invoice)) {
        throw new RpcFault('CONFLICT')
      }
      await verifySalesCustomer(tx, actor, invoice.customerPartyId, true)
      await inspectSalesReturnHistory(tx, {...scope, originalSalesInvoiceId: invoice.id})
      const history = await tx.salesReturnLine.findMany({
        where: { ...scope, originalSalesInvoiceId: invoice.id },
        select: {
          originalSalesInvoiceLineId: true,
          returnedQuantityScaled: true,
          salesReturn: { select: { status: true } }
        }
      })
      const usedByLine = new Map<string, { posted: bigint; pending: bigint }>()
      for (const entry of history) {
        const status = entry.salesReturn.status
        if (status !== 'POSTED' && status !== 'DRAFT' &&
          status !== 'PENDING_APPROVAL' && status !== 'APPROVED') continue
        const totals = usedByLine.get(entry.originalSalesInvoiceLineId) ??
          { posted: 0n, pending: 0n }
        if (status === 'POSTED') totals.posted += entry.returnedQuantityScaled
        else totals.pending += entry.returnedQuantityScaled
        usedByLine.set(entry.originalSalesInvoiceLineId, totals)
      }
      const lines = [...invoice.lines].sort((a, b) => a.lineNumber - b.lineNumber)
        .map(line => {
          const used = usedByLine.get(line.id) ?? { posted: 0n, pending: 0n }
          let remaining: bigint
          try {
            remaining = remainingReturnQuantity(line.invoicedQuantityScaled,
              line.returnedQuantityScaled, used.posted, used.pending)
          } catch {
            throw new RpcFault('CONFLICT')
          }
          if (!line.isStockItem || line.requiresLotTracking ||
            line.requiresSerialTracking || line.requiresExpiryCheck) remaining = 0n
          return {
            id: line.id, productName: line.productNameSnapshot,
            unitName: line.unitNameSnapshot ?? line.unitCodeSnapshot ?? '',
            quantityScale: line.quantityScale,
            remainingQuantityScaled: remaining.toString()
          }
        })
      return {
        legalEntityId: query.legalEntityId, branchId: query.branchId,
        id: invoice.id, invoiceCode: invoice.invoiceCode,
        customerName: invoice.customerNameSnapshot,
        postedAt: invoice.postedAt.toISOString(), lines
      }
    })
  }
}
