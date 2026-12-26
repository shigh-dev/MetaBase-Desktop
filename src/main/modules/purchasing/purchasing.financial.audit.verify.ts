// src\main\modules\purchasing\purchasing.financial.audit.verify.ts
import { createHash } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { invoiceCurrencyTotals } from './purchasing.invoices.data'
import type { PurchaseFinancialIssue } from
  '../../../shared/contracts/purchasing-financial-integrity'

export async function auditPurchaseInvoiceDraftIntegrity(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  invoice: { readonly id: string; readonly legalEntityId: string;
    readonly branchId: string; readonly sourceEventId: string | null;
    readonly expectedLineCount: number; readonly currencyTotalsSnapshot: Prisma.JsonValue | null }
): Promise<readonly PurchaseFinancialIssue[]> {
  const rows = await tx.auditEvent.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
    branchId: invoice.branchId, resourceType: 'PURCHASE_INVOICE',
    resourceId: invoice.id, actionCode: 'PURCHASE_INVOICE_CREATE_DRAFT',
    outcome: 'SUCCESS'
  }, select: { id: true, chainKey: true, chainSequence: true,
    previousEventHash: true, eventHash: true, resourceVersionAfter: true,
    afterSnapshot: true }, take: 2 })
  if (rows.length !== 1 || rows[0].resourceVersionAfter !== 1 ||
    !rows[0].eventHash || !rows[0].chainKey.startsWith('purchasing.invoices.v1:')) {
    return ['INVOICE_AUDIT_MISSING']
  }
  const event = rows[0]
  if (!event.afterSnapshot || typeof event.afterSnapshot !== 'object' ||
    Array.isArray(event.afterSnapshot)) return ['INVOICE_AUDIT_MISSING']
  let expectedTotalsDigest: string
  try {
    const totals = invoiceCurrencyTotals(invoice.currencyTotalsSnapshot).map((row) => ({
      currencyCode: row.currencyCode, grossMinor: row.grossMinor,
      discountMinor: row.discountMinor, taxMinor: row.taxMinor,
      totalMinor: row.totalMinor, ...(row.laborFeeMinor ? { laborFeeMinor: row.laborFeeMinor } : {})
    }))
    expectedTotalsDigest = createHash('sha256')
      .update(JSON.stringify(totals), 'utf8').digest('hex')
  } catch { return ['INVOICE_AUDIT_MISSING'] }
  const snapshot = event.afterSnapshot as Record<string, unknown>
  if (snapshot.sourceReceiptId !== invoice.sourceEventId ||
    snapshot.invoiceLineCount !== invoice.expectedLineCount ||
    snapshot.totalsDigest !== expectedTotalsDigest) return ['INVOICE_AUDIT_MISSING']
  const predecessor = event.chainSequence > 1n ? await tx.auditEvent.findFirst({ where: {
    tenantId: actor.tenantId, chainKey: event.chainKey,
    chainSequence: event.chainSequence - 1n
  }, select: { eventHash: true } }) : null
  if (event.chainSequence < 1n ||
    (event.chainSequence === 1n && event.previousEventHash !== null) ||
    (event.chainSequence > 1n &&
      (!predecessor || predecessor.eventHash !== event.previousEventHash))) {
    return ['INVOICE_AUDIT_CHAIN_BROKEN']
  }
  return []
}
