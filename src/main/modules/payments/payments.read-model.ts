// src\main\modules\payments\payments.read-model.ts
import { RpcFault } from '../../platform/ipc/rpc-router'
import { Prisma } from '../../../../generated/prisma/client'
import type { PaymentReceiptRecord } from '../../../shared/contracts/payments/payment-receipts'
export const receiptSelect = {
  id: true, legalEntityId: true, branchId: true,
  paymentCode: true, sourceDocumentId: true, sourceDocumentType:true, source:true, direction:true, partyId: true,
  partyAccountId: true, paymentMethodId: true, currencyCode: true,
  amountMinor: true, allocatedAmountMinor: true, unallocatedAmountMinor: true,
  status: true, version: true, paymentDate: true, createdAt: true,
  postedAt: true
} as const satisfies Prisma.PaymentSelect
export type ReceiptRow = Prisma.PaymentGetPayload<{ select: typeof receiptSelect }>
export function receiptRecord(row: ReceiptRow): PaymentReceiptRecord {
  if (row.sourceDocumentType!=='SALES_INVOICE'||row.source!=='SALES_INVOICE'||row.direction!=='RECEIPT'||!row.sourceDocumentId || !row.partyId || !row.partyAccountId) {
    throw new RpcFault('CONFLICT')
  }
  return { id: row.id, legalEntityId: row.legalEntityId, branchId: row.branchId,
    paymentCode: row.paymentCode, salesInvoiceId: row.sourceDocumentId,
    partyId: row.partyId, partyAccountId: row.partyAccountId,
    paymentMethodId: row.paymentMethodId, currencyCode: row.currencyCode,
    amountMinor: row.amountMinor.toString(),
    allocatedAmountMinor: row.allocatedAmountMinor.toString(),
    unallocatedAmountMinor: row.unallocatedAmountMinor.toString(),
    status: row.status, version: row.version,
    paymentDate: row.paymentDate.toISOString(), createdAt: row.createdAt.toISOString(),
    postedAt: row.postedAt?.toISOString() ?? null, paymentPosted: row.status === 'POSTED' }
}
