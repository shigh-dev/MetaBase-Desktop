// src/main/modules/connect/connect.read.catalog.ts
import type { ConnectDatasetSpec } from './connect.datasets'
export const catalogDatasets = [
  {table:'Product',scope:'tenant',columns:['id', 'categoryId', 'brandId', 'baseUnitId', 'taxCategoryId', 'code', 'name', 'shortName', 'kind', 'status', 'hasVariants', 'isSellable', 'isPurchasable', 'trackInventory', 'createdAt', 'updatedAt']},
  {table:'ProductVariant',scope:'tenant',columns:['id', 'productId', 'variantKey', 'sku', 'name', 'displayName', 'status', 'isDefault', 'isSellable', 'isPurchasable']},
  {table:'Category',scope:'tenant',columns:['id', 'parentCategoryId', 'code', 'name', 'status']},
  {table:'Brand',scope:'tenant',columns:['id', 'code', 'name', 'status']},
  {table:'ProductBarcode',scope:'tenant',columns:['id', 'productId', 'productVariantId', 'value', 'status', 'isPrimary']},
  {table:'ProductUnit',scope:'tenant',columns:['id', 'productId', 'productVariantId', 'unitId', 'code', 'displayName', 'status', 'isBaseUnit', 'isStockUnit', 'isSalesUnit', 'isPurchaseUnit', 'quantityScale']},
  {table:'Unit',scope:'optional',columns:['id', 'code', 'name', 'symbol', 'status', 'quantityScale']},
] as const satisfies readonly ConnectDatasetSpec[]
