// src/main/modules/connect/connect.read.sales.ts
import type { ConnectDatasetSpec } from './connect.datasets'
export const salesDatasets = [
  {table:'SalesInvoice',scope:'tenant',columns:['id', 'legalEntityId', 'branchId', 'customerPartyId', 'documentNumber', 'status', 'customerNameSnapshot', 'invoiceDate', 'accountingDate', 'dueDate', 'postedAt', 'createdAt', 'updatedAt']},
  {table:'SalesInvoiceLine',scope:'tenant',columns:['id', 'salesInvoiceId', 'branchId', 'warehouseId', 'productId', 'productVariantId', 'unitId', 'currencyCode', 'lineNumber', 'status', 'productNameSnapshot', 'unitNameSnapshot', 'quantityScale', 'invoicedQuantityScaled', 'unitPriceScaled', 'unitPriceScale', 'grossAmountMinor', 'discountMinor', 'taxableAmountMinor', 'taxMinor', 'lineTotalMinor', 'costBasisMinor', 'costCurrencyCode']},
  {table:'SalesInvoiceCurrencyTotal',scope:'tenant',columns:['id', 'salesInvoiceId', 'currencyCode', 'grossAmountMinor', 'totalDiscountMinor', 'taxableAmountMinor', 'taxAmountMinor', 'totalAmountMinor', 'isFinalized']},
  {table:'SalesReturn',scope:'tenant',columns:['id', 'branchId', 'originalSalesInvoiceId', 'customerPartyId', 'documentNumber', 'status', 'returnDate', 'accountingDate', 'customerNameSnapshot', 'postedAt']},
  {table:'SalesReturnLine',scope:'tenant',columns:['id', 'salesReturnId', 'originalSalesInvoiceLineId', 'branchId', 'productId', 'productVariantId', 'unitId', 'currencyCode', 'lineNumber', 'status', 'productNameSnapshot', 'quantityScale', 'returnedQuantityScaled', 'unitPriceScale', 'returnUnitPriceScaled', 'grossAmountMinor', 'discountMinor', 'taxMinor', 'lineTotalMinor']},
  {table:'SalesOrder',scope:'tenant',columns:['id', 'branchId', 'customerPartyId', 'documentNumber', 'status', 'orderDate']},
  {table:'SalesOrderLine',scope:'tenant',columns:['id', 'salesOrderId', 'productId', 'productVariantId', 'unitId', 'currencyCode', 'lineNumber', 'status', 'productNameSnapshot', 'quantityScale', 'orderedQuantityScaled', 'unitPriceScaled', 'unitPriceScale', 'lineTotalMinor']},
  {table:'DeliveryNote',scope:'tenant',columns:['id', 'branchId', 'warehouseId', 'salesOrderId', 'documentNumber', 'status']},
  {table:'DeliveryNoteLine',scope:'tenant',columns:['id', 'deliveryNoteId', 'productId', 'productVariantId', 'unitId', 'lineNumber', 'status', 'quantityScale']},
] as const satisfies readonly ConnectDatasetSpec[]
