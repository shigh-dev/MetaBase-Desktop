// src/main/modules/connect/connect.read.inventory.ts
import type { ConnectDatasetSpec } from './connect.datasets'
export const inventoryDatasets = [
  {table:'Warehouse',scope:'tenant',columns:['id', 'legalEntityId', 'branchId', 'code', 'name', 'status']},
  {table:'StorageLocation',scope:'tenant',columns:['id', 'warehouseId', 'code', 'name', 'status']},
  {table:'StorageBin',scope:'tenant',columns:['id', 'storageLocationId', 'code', 'name', 'status']},
  {table:'StockBalance',scope:'tenant',columns:['id', 'legalEntityId', 'branchId', 'warehouseId', 'productId', 'productVariantId', 'unitId', 'lotId', 'status', 'quantityScale', 'onHandQuantityScaled', 'reservedQuantityScaled', 'availableQuantityScaled', 'quarantinedQuantityScaled', 'damagedQuantityScaled', 'inventoryValueMinor', 'valuationCurrencyCode', 'calculatedAt']},
  {table:'StockMovement',scope:'tenant',columns:['id', 'branchId', 'warehouseId', 'productId', 'productVariantId', 'unitId', 'lotId', 'quantityDeltaScaled', 'quantityScale', 'baseQuantityDeltaScaled', 'baseQuantityScale', 'unitCostScaled', 'unitCostScale', 'totalCostMinor', 'costCurrencyCode', 'sourceDocumentNumber', 'effectiveAt', 'postedAt']},
  {table:'StockTransfer',scope:'tenant',columns:['id', 'fromBranchId', 'toBranchId', 'fromWarehouseId', 'toWarehouseId', 'documentNumber', 'status']},
  {table:'StockTransferLine',scope:'tenant',columns:['id', 'stockTransferId', 'productId', 'productVariantId', 'unitId', 'quantityScale']},
  {table:'StockAdjustment',scope:'tenant',columns:['id', 'branchId', 'warehouseId', 'documentNumber', 'status']},
  {table:'StockCount',scope:'tenant',columns:['id', 'branchId', 'warehouseId', 'documentNumber', 'status']},
] as const satisfies readonly ConnectDatasetSpec[]
