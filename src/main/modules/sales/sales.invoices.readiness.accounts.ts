import { isCurrencyCode } from '../../../shared/contracts/money'
// src/main/modules/sales/sales.invoices.readiness.accounts.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { SalesActor } from './sales.permission-definitions'
import type { SalesInvoiceCurrencyReadiness } from
  '../../../shared/contracts/sales/sales-invoices/sales-invoice-readiness'

type Invoice = Prisma.SalesInvoiceGetPayload<{ include: {
  lines: true; currencyTotals: true
} }>

export async function inspectSalesReceivables(
  tx: Prisma.TransactionClient, actor: SalesActor, invoice: Invoice
): Promise<readonly SalesInvoiceCurrencyReadiness[]> {
  const rows: SalesInvoiceCurrencyReadiness[] = []
  if (!invoice.customerPartyId) return rows
  const settings = await tx.legalEntitySettings.findFirst({ where: { tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId }, select: { functionalCurrencyCode: true } })
  for (const entry of [...invoice.currencyTotals].sort((a, b) =>
    a.currencyCode.localeCompare(b.currencyCode))) {
    if (!isCurrencyCode(entry.currencyCode)) continue
    const account = await tx.partyAccount.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
      partyId: invoice.customerPartyId, currencyCode: entry.currencyCode,
      accountType: 'RECEIVABLE', status: 'ACTIVE', archivedAt: null
    }, select: { id: true, ledgerAccountId: true, status: true,
      ledgerAccount: { select: { status: true, archivedAt: true, type: true, normalBalance: true,
        isPostable: true, allowAutomaticPosting: true,
        currencyPolicy: true, currencyCode: true } } } })
    const ledger = account?.ledgerAccount
    const ready = !!account?.ledgerAccountId && !!ledger &&
      ledger.status === 'ACTIVE' && !ledger.archivedAt && ledger.type === 'ASSET' &&
      ledger.normalBalance === 'DEBIT' && ledger.isPostable &&
      ledger.allowAutomaticPosting &&
      (ledger.currencyPolicy === 'MULTI_CURRENCY' || ledger.currencyPolicy === 'BASE_ONLY' && entry.currencyCode === settings?.functionalCurrencyCode ||
        ledger.currencyPolicy === 'SPECIFIC_CURRENCY' &&
          ledger.currencyCode === entry.currencyCode)
    rows.push({ currencyCode: entry.currencyCode,
      totalAmountMinor: entry.totalAmountMinor.toString(),
      receivableAccountReady: ready, invoiceTaxFinalized: false })
  }
  return rows
}
