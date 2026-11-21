import { Prisma } from '../../../../generated/prisma/client'
import type { StockAdjustmentRecord } from '../../../shared/contracts/stock-adjustments-counts'

/** No internal notes, actor identifiers, or financial data in a read DTO. */
export const adjustmentSelect = {
  id: true, tenantId: true, legalEntityId: true, branchId: true,
  warehouseId: true, storageLocationId: true, storageBinId: true,
  unitId: true, stockCountId: true, adjustmentCode: true, status: true,
  reason: true, requiresApproval: true, approvalReference: true,
  expectedMovementCount: true, postedMovementCount: true, version: true
} as const satisfies Prisma.StockAdjustmentSelect
export type AdjustmentRow = Prisma.StockAdjustmentGetPayload<{ select: typeof adjustmentSelect }>
export function adjustmentToRecord(row: AdjustmentRow): StockAdjustmentRecord {
  return { id: row.id, tenantId: row.tenantId, legalEntityId: row.legalEntityId,
    branchId: row.branchId, warehouseId: row.warehouseId,
    storageLocationId: row.storageLocationId, storageBinId: row.storageBinId,
    unitId: row.unitId, stockCountId: row.stockCountId,
    adjustmentCode: row.adjustmentCode, status: row.status, reason: row.reason,
    requiresApproval: row.requiresApproval, approvalReference: row.approvalReference,
    expectedMovementCount: row.expectedMovementCount,
    postedMovementCount: row.postedMovementCount, version: row.version }
}
