// src/main/modules/connect/connect.read.purchasing.ts
import type { ConnectDatasetSpec } from './connect.datasets'
export const purchasingDatasets = [
  {table:'PurchaseInvoice',scope:'tenant',columns:['id', 'legalEntityId', 'branchId', 'supplierPartyId', 'documentNumber', 'supplierInvoiceNumber', 'status', 'supplierNameSnapshot', 'invoiceDate', 'accountingDate', 'dueDate', 'postedAt', 'createdAt', 'updatedAt']},
  {table:'PurchaseInvoiceLine',scope:'tenant',columns:['id', 'purchaseInvoiceId', 'branchId', 'warehouseId', 'productId', 'productVariantId', 'unitId', 'currencyCode', 'lineNumber', 'status', 'productNameSnapshot', 'unitNameSnapshot', 'quantityScale', 'invoicedQuantityScaled', 'unitPriceScaled', 'unitPriceScale', 'grossAmountMinor', 'discountMinor', 'taxableAmountMinor', 'taxMinor', 'lineTotalMinor', 'costBasisMinor']},
  {table:'PurchaseReturn',scope:'tenant',columns:['id', 'branchId', 'originalPurchaseInvoiceId', 'supplierPartyId', 'documentNumber', 'status', 'returnDate', 'accountingDate', 'supplierNameSnapshot', 'postedAt']},
  {table:'PurchaseReturnLine',scope:'tenant',columns:['id', 'purchaseReturnId', 'originalPurchaseInvoiceLineId', 'branchId', 'productId', 'productVariantId', 'unitId', 'currencyCode', 'lineNumber', 'status', 'productNameSnapshot', 'quantityScale', 'returnedQuantityScaled', 'returnUnitPriceScaled', 'unitPriceScale', 'grossAmountMinor', 'discountMinor', 'taxMinor', 'lineTotalMinor']},
  {table:'PurchaseOrder',scope:'tenant',columns:['id', 'branchId', 'supplierPartyId', 'documentNumber', 'status', 'orderDate', 'expectedDeliveryAt']},
  {table:'PurchaseOrderLine',scope:'tenant',columns:['id', 'purchaseOrderId', 'productId', 'productVariantId', 'unitId', 'currencyCode', 'lineNumber', 'status', 'productNameSnapshot', 'quantityScale', 'orderedQuantityScaled', 'unitPriceScaled', 'unitPriceScale', 'lineTotalMinor']},
  {table:'GoodsReceipt',scope:'tenant',columns:['id', 'branchId', 'warehouseId', 'purchaseOrderId', 'supplierPartyId', 'documentNumber', 'status', 'physicallyReceivedAt', 'postedAt']},
  {table:'GoodsReceiptLine',scope:'tenant',columns:['id', 'goodsReceiptId', 'productId', 'productVariantId', 'unitId', 'lineNumber', 'status', 'productNameSnapshot', 'quantityScale', 'physicallyReceivedQuantityScaled', 'acceptedQuantityScaled']},
] as const satisfies readonly ConnectDatasetSpec[]
