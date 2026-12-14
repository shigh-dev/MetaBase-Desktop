// src/main/modules/connect/connect.read.pricing.ts
import type { ConnectDatasetSpec } from './connect.datasets'
export const pricingDatasets = [
  {table:'PriceList',scope:'tenant',columns:['id', 'legalEntityId', 'code', 'name', 'currencyCode', 'status']},
  {table:'PriceListItem',scope:'tenant',columns:['id', 'priceListId', 'productId', 'productVariantId', 'unitId', 'currencyCode', 'status', 'unitPriceScaled', 'unitPriceScale', 'minimumQuantityScaled', 'quantityScale', 'taxIncluded', 'effectiveFrom', 'effectiveUntil']},
  {table:'BranchPrice',scope:'tenant',columns:['id', 'legalEntityId', 'branchId', 'productId', 'productVariantId', 'unitId', 'currencyCode', 'status', 'unitPriceScaled', 'unitPriceScale', 'taxIncluded', 'effectiveFrom', 'effectiveUntil']},
  {table:'TaxCategory',scope:'tenant',columns:['id', 'code', 'name', 'status']},
  {table:'TaxRate',scope:'tenant',columns:['id', 'taxRuleId', 'status', 'rateNumerator', 'rateDenominator', 'effectiveFrom', 'effectiveUntil']},
] as const satisfies readonly ConnectDatasetSpec[]
