import { isCurrencyCode } from '../../../shared/contracts/money'
// src/main/modules/sales/sales.register.service.ts
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeSalesOperation, SALES_PERMISSIONS } from './sales.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS } from '../accounting/accounting.access'
import { verifySalesScope } from './sales.orders.eligibility'
import { verifyPostedSalesJournal } from './sales.invoices.posting'
import { readVerifiedSalesReturnCredits } from '../sales-returns/sales-returns.posting'
import { isSalesRegisterQuery } from '../../../shared/contracts/sales/sales-register'
import type { SalesRegisterQuery, SalesRegisterPage, SalesRegisterRow } from '../../../shared/contracts/sales/sales-register'

export const salesRegisterService = {
  async list(context: RpcContext, q: SalesRegisterQuery): Promise<SalesRegisterPage> {
    if (!isSalesRegisterQuery(q)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSalesOperation(context, SALES_PERMISSIONS.INVOICES_VIEW, q.legalEntityId, q.branchId)
    const others = await Promise.all([
      authorizePartiesOperation(context, PARTIES_PERMISSIONS.VIEW),
      authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW),
      authorizeAccounting(context, ACCOUNTING_PERMISSIONS.JOURNALS_VIEW, q.legalEntityId)
    ])
    if (others.some(value => value.tenantId !== actor.tenantId || value.userId !== actor.userId ||
      value.membershipId !== actor.membershipId || value.deviceId !== actor.deviceId ||
      value.sessionId !== actor.sessionId)) throw new RpcFault('ACCESS_DENIED')
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await verifySalesScope(tx, actor, q.legalEntityId, q.branchId)
      const scope = { tenantId: actor.tenantId, legalEntityId: q.legalEntityId, branchId: q.branchId }
      const start = q.from ? new Date(`${q.from}T00:00:00.000Z`) : null
      const end = q.to ? new Date(`${q.to}T00:00:00.000Z`) : null
      if (end) end.setUTCDate(end.getUTCDate() + 1)
      const search = q.search.trim()
      const where = {
        ...scope, status: 'POSTED' as const,
        postedAt: { not: null, ...(start ? { gte: start } : {}), ...(end ? { lt: end } : {}) },
        ...(search ? { OR: [{ invoiceCode: { contains: search } }, { customerNameSnapshot: { contains: search } }] } : {})
      }
      const [invoices, total] = await Promise.all([
        tx.salesInvoice.findMany({ where, include: { lines: true, currencyTotals: true },
          orderBy: [{ postedAt: 'desc' }, { id: 'desc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
        tx.salesInvoice.count({ where })
      ])
      if (invoices.length === 0) {
        return { legalEntityId: q.legalEntityId, branchId: q.branchId,
          page: q.page, pageSize: q.pageSize, total, items: [] }
      }
      const ids = invoices.map(invoice => invoice.id)
      const [returns, journals] = await Promise.all([
        tx.salesReturn.findMany({ where: { ...scope, originalSalesInvoiceId: { in: ids },
          status: { notIn: ['CANCELLED', 'VOIDED'] } },
          select: { id: true, originalSalesInvoiceId: true, status: true } }),
        tx.journalEntry.findMany({ where: { ...scope, salesInvoiceId: { in: ids },
          sourceType: 'SALES_INVOICE', status: 'POSTED' }, include: { lines: true } })
      ])
      const returnsByInvoice = new Map<string, typeof returns>()
      for (const entry of returns) {
        const group = returnsByInvoice.get(entry.originalSalesInvoiceId) ?? []
        group.push(entry)
        returnsByInvoice.set(entry.originalSalesInvoiceId, group)
      }
      const journalsByInvoice = new Map<string, typeof journals>()
      for (const journal of journals) {
        if (!journal.salesInvoiceId) continue
        const group = journalsByInvoice.get(journal.salesInvoiceId) ?? []
        group.push(journal)
        journalsByInvoice.set(journal.salesInvoiceId, group)
      }
      const currencyCodes = [...new Set(journals.map(row => row.baseCurrencyCode))]
      const currencies = await tx.currency.findMany({ where: { code: { in: currencyCodes } },
        select: { code: true, minorUnits: true } })
      const currencyByCode = new Map(currencies.map(row => [row.code, row.minorUnits]))
      const postedReturnIds = returns.filter(row => row.status === 'POSTED').map(row => row.id)
      const reversingJournals = postedReturnIds.length ? await tx.journalEntry.findMany({ where: {
        ...scope, salesReturnId: { in: postedReturnIds }, sourceType: 'SALES_RETURN', status: 'POSTED'
      }, include: { lines: true } }) : []
      const reversalsByReturn = new Map<string, typeof reversingJournals>()
      for (const journal of reversingJournals) {
        if (!journal.salesReturnId) continue
        const group = reversalsByReturn.get(journal.salesReturnId) ?? []
        group.push(journal)
        reversalsByReturn.set(journal.salesReturnId, group)
      }
      const items: SalesRegisterRow[] = []
      for (const invoice of invoices) {
        if (!invoice.postedAt) throw new RpcFault('CONFLICT')
        const returnRows = returnsByInvoice.get(invoice.id) ?? []
        const posted = returnRows.filter(row => row.status === 'POSTED')
        const base = { id: invoice.id, invoiceCode: invoice.invoiceCode,
          customerName: invoice.customerNameSnapshot, postedAt: invoice.postedAt.toISOString(),
          returnCount: returnRows.length, postedReturnCount: posted.length }
        const invalid: SalesRegisterRow = { ...base, verified: false, currencyCode: null,
          minorUnits: null, revenueMinor: null, costMinor: null, netRevenueMinor: null, netCostMinor: null }
        if (!await verifyPostedSalesJournal(tx, actor, invoice)) { items.push(invalid); continue }
        const foundJournals = journalsByInvoice.get(invoice.id) ?? []
        const journal = foundJournals.length === 1 ? foundJournals[0] : null
        const currency = journal?.baseCurrencyCode
        if (!isCurrencyCode(currency)) { items.push(invalid); continue }
        const units = currencyByCode.get(currency)
        const revenue = journal?.lines.find(line => line.lineKey === 'REVENUE')?.creditMinor
        const cost = journal?.lines.find(line => line.lineKey === 'COST_OF_GOODS_SOLD')?.debitMinor
        if (units === undefined || units < 0 || units > 6 || revenue === undefined ||
          cost === undefined || revenue < 0n || cost < 0n) { items.push(invalid); continue }
        let credited = 0n
        let returnedCost = 0n
        if (posted.length > 0) {
          if (posted.length !== 1) { items.push(invalid); continue }
          try {
            credited = await readVerifiedSalesReturnCredits(tx, actor, {
              legalEntityId: q.legalEntityId, branchId: q.branchId, invoiceId: invoice.id
            })
            const reversals = reversalsByReturn.get(posted[0].id) ?? []
            const reversal = reversals.length === 1 ? reversals[0] : null
            const value = reversal?.lines.find(line => line.lineKey === 'INVENTORY')?.debitMinor
            if (value === undefined || reversal?.baseCurrencyCode !== currency ||
              credited <= 0n || credited > revenue || value < 0n || value > cost) throw new RpcFault('CONFLICT')
            returnedCost = value
          } catch (error: unknown) {
            if (error instanceof RpcFault && error.code === 'CONFLICT') { items.push(invalid); continue }
            throw error
          }
        }
        items.push({ ...base, verified: true, currencyCode: currency, minorUnits: units,
          revenueMinor: revenue.toString(), costMinor: cost.toString(),
          netRevenueMinor: (revenue - credited).toString(), netCostMinor: (cost - returnedCost).toString() })
      }
      return { legalEntityId: q.legalEntityId, branchId: q.branchId, page: q.page,
        pageSize: q.pageSize, total, items }
    })
  }
}
