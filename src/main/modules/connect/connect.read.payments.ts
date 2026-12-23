// src/main/modules/connect/connect.read.payments.ts
import type { ConnectDatasetSpec } from './connect.datasets'
export const paymentsDatasets = [
  {table:'Payment',scope:'tenant',columns:['id', 'legalEntityId', 'branchId', 'partyId', 'partyAccountId', 'paymentMethodId', 'currencyCode', 'documentNumber', 'direction', 'sourceDocumentType', 'status', 'settlementStatus', 'amountMinor', 'feeAmountMinor', 'allocatedAmountMinor', 'unallocatedAmountMinor', 'partyNameSnapshot', 'paymentMethodNameSnapshot', 'paymentDate', 'postedAt']},
  {table:'PaymentAllocation',scope:'tenant',columns:['id', 'paymentId', 'partyAccountId', 'branchId', 'currencyCode', 'status', 'kind', 'targetType', 'partyOpeningId', 'partyPaymentId', 'salesInvoiceId', 'purchaseInvoiceId', 'salesReturnId', 'purchaseReturnId', 'amountMinor', 'targetDocumentNumberSnapshot', 'effectiveAt', 'postedAt']},
  {table:'Refund',scope:'tenant',columns:['id', 'branchId', 'partyId', 'partyAccountId', 'originalPaymentId', 'salesReturnId', 'purchaseReturnId', 'currencyCode', 'documentNumber', 'status', 'amountMinor', 'refundDate', 'postedAt']},
  {table:'PaymentMethod',scope:'tenant',columns:['id', 'code', 'name', 'status']},
] as const satisfies readonly ConnectDatasetSpec[]
