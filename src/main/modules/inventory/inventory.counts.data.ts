// src/main/modules/inventory/inventory.counts.data.ts
import { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'

import type { StockCountRecord } from '../../../shared/contracts/stock-adjustments-counts'

import { decodeOpeningFx } from './inventory.opening.valuation'
import type { CountDisplayLine } from '../../../shared/contracts/inventory-count-entry'

export const countSelect = {
  id: true,
  tenantId: true,
  legalEntityId: true,
  branchId: true,
  warehouseId: true,
  storageLocationId: true,
  countCode: true,
  type: true,
  status: true,
  isBlindCount: true,
  freezeExpectedBalance: true,
  expectedLineCount: true,
  countedLineCount: true,
  varianceLineCount: true,
  sourceMovementWatermark: true,
  sourceLedgerHash: true,
  requiresApproval: true,
  approvalReference: true,
  version: true
} as const satisfies Prisma.StockCountSelect

export const countLineSelect = {
  id: true,
  stockCountId: true,
  tenantId: true,
  legalEntityId: true,
  branchId: true,
  warehouseId: true,
  storageLocationId: true,
  storageBinId: true,

  productId: true,
  productVariantId: true,
  unitId: true,
  lotId: true,
  serialNumberId: true,

  lineKey: true,
  lineNumber: true,
  status: true,

  quantityScale: true,
  expectedQuantityScaled: true,
  countedQuantityScaled: true,
  varianceQuantityScaled: true,

  baseQuantityScale: true,
  expectedBaseQuantityScaled: true,
  countedBaseQuantityScaled: true,
  varianceBaseQuantityScaled: true,

  openingUnitCostMinor: true,
  openingCostCurrencyCode: true,
  openingFxSnapshot: true,
  countAttemptNumber: true,
  requiresReview: true,
  version: true,

  product: {
    select: {
      name: true,
      code: true,
      hasVariants: true
    }
  },

  variant: {
    select: {
      name: true,
      displayName: true,
      variantKey: true,
      sourceKey: true
    }
  },

  unit: {
    select: {
      tenantId: true,
      name: true,
      code: true
    }
  },

  storageLocation: {
    select: {
      name: true,
      code: true
    }
  },

  storageBin: {
    select: {
      name: true,
      code: true
    }
  },

  lot: {
    select: {
      lotNumber: true
    }
  },

  serialNumber: {
    select: {
      serialNumber: true
    }
  }
} as const satisfies Prisma.StockCountLineSelect

export type CountRow = Prisma.StockCountGetPayload<{
  select: typeof countSelect
}>

export type CountLineRow = Prisma.StockCountLineGetPayload<{
  select: typeof countLineSelect
}>

function label(...values: readonly (string | null | undefined)[]): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim()
    }
  }

  return null
}

export function countToRecord(row: CountRow): StockCountRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    legalEntityId: row.legalEntityId,
    branchId: row.branchId,
    warehouseId: row.warehouseId,
    storageLocationId: row.storageLocationId,

    countCode: row.countCode,
    type: row.type,
    status: row.status,

    isBlindCount: row.isBlindCount,
    freezeExpectedBalance: row.freezeExpectedBalance,

    expectedLineCount: row.expectedLineCount,
    countedLineCount: row.countedLineCount,
    varianceLineCount: row.varianceLineCount,

    sourceMovementWatermark: row.sourceMovementWatermark,

    sourceLedgerHash: row.sourceLedgerHash,

    requiresApproval: row.requiresApproval,
    approvalReference: row.approvalReference,
    version: row.version
  }
}

export function countLineToRecord(row: CountLineRow, blind: boolean, viewOpeningCost = false): CountDisplayLine {
  if (row.unit.tenantId !== null && row.unit.tenantId !== row.tenantId) {
    throw new RpcFault('CONFLICT')
  }

  const openingFx = viewOpeningCost && row.openingFxSnapshot !== null ? decodeOpeningFx(row.openingFxSnapshot) : null
  const internalBase =
    !row.product.hasVariants &&
    row.variant.sourceKey === 'METABASE:BASE_VARIANT_V1' &&
    row.variant.variantKey === 'BASE'

  return {
    id: row.id,
    stockCountId: row.stockCountId,

    tenantId: row.tenantId,
    legalEntityId: row.legalEntityId,
    branchId: row.branchId,
    warehouseId: row.warehouseId,

    storageLocationId: row.storageLocationId,
    storageBinId: row.storageBinId,

    productId: row.productId,
    productVariantId: row.productVariantId,
    unitId: row.unitId,
    lotId: row.lotId,
    serialNumberId: row.serialNumberId,

    openingFx,
    openingCostScale: viewOpeningCost && row.openingUnitCostMinor !== null ? (openingFx?.sourceScale ?? 2) : null,
    openingUnitCostMinor: viewOpeningCost ? row.openingUnitCostMinor?.toString() ?? null : null,
    openingCostCurrencyCode: viewOpeningCost ? row.openingCostCurrencyCode : null,
    productName: row.product.name,
    productCode: row.product.code,

    variantLabel: internalBase
      ? null
      : label(row.variant.displayName, row.variant.name, row.variant.variantKey),

    unitName: row.unit.name,
    unitCode: row.unit.code,

    locationLabel: label(row.storageLocation?.name, row.storageLocation?.code),

    binLabel: label(row.storageBin?.name, row.storageBin?.code),

    lotLabel: label(row.lot?.lotNumber),

    serialLabel: label(row.serialNumber?.serialNumber),

    lineKey: row.lineKey,
    lineNumber: row.lineNumber,
    status: row.status,

    quantityScale: row.quantityScale,

    expectedQuantityScaled: blind ? null : (row.expectedQuantityScaled?.toString() ?? null),

    countedQuantityScaled: row.countedQuantityScaled?.toString() ?? null,

    varianceQuantityScaled: blind ? null : (row.varianceQuantityScaled?.toString() ?? null),

    baseQuantityScale: row.baseQuantityScale,

    expectedBaseQuantityScaled: blind ? null : (row.expectedBaseQuantityScaled?.toString() ?? null),

    countedBaseQuantityScaled: row.countedBaseQuantityScaled?.toString() ?? null,

    varianceBaseQuantityScaled: blind ? null : (row.varianceBaseQuantityScaled?.toString() ?? null),

    countAttemptNumber: row.countAttemptNumber,
    requiresReview: row.requiresReview,
    version: row.version
  }
}
