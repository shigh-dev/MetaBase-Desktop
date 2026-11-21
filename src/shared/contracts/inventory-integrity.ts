import { hasOnlyInventoryKeys, isInventoryInteger, isInventoryRecord,
  isInventoryUuid } from './inventory-validation'
import type { InventoryWarehouseScope } from './inventory-validation'

export const INVENTORY_INTEGRITY_METHODS = {
  CHECK: 'inventory.integrity.check'
} as const

export const INVENTORY_INTEGRITY_ISSUES = [
  'LEDGER_TRUNCATED', 'BALANCES_TRUNCATED', 'TRANSFER_EVENTS_TRUNCATED',
  'SERIALS_TRUNCATED', 'SERIAL_MOVEMENT_MISMATCH',
  'BALANCE_MISSING', 'BALANCE_WITHOUT_LEDGER', 'BALANCE_NON_CURRENT',
  'BALANCE_QUANTITY_MISMATCH', 'BALANCE_MOVEMENT_COUNT_MISMATCH',
  'BALANCE_AVAILABLE_MISMATCH', 'BALANCE_NEGATIVE',
  'BALANCE_RESERVATION_MISMATCH', 'TRANSFER_SHIPMENT_WITHOUT_MOVEMENT',
  'TRANSFER_RECEIPT_WITHOUT_MOVEMENT', 'TRANSFER_RECEIPT_EXCEEDS_SHIPMENT',
  'SERIAL_LOCATION_INCONSISTENT', 'SERIAL_STATUS_INCONSISTENT',
  'AUDIT_CHAIN_INCOMPLETE', 'AUDIT_CHAIN_TAMPERED'
] as const
export type InventoryIntegrityIssueCode = (typeof INVENTORY_INTEGRITY_ISSUES)[number]

export interface InventoryIntegrityRequest extends InventoryWarehouseScope {
  readonly maxBalances: number
  readonly maxLedgerEvents: number
  readonly maxTransferEvents: number
}
export interface InventoryIntegrityIssue {
  readonly code: InventoryIntegrityIssueCode
  readonly resourceType: 'STOCK_BALANCE' | 'STOCK_MOVEMENT' |
    'STOCK_TRANSFER_SHIPMENT' | 'STOCK_TRANSFER_RECEIPT' | 'SERIAL_NUMBER' | 'AUDIT_EVENT'
  readonly resourceId: string | null
}
export interface InventoryIntegrityResult {
  readonly legalEntityId: string
  readonly branchId: string
  readonly warehouseId: string
  readonly status: 'OK' | 'ISSUES' | 'INCOMPLETE'
  readonly balancesChecked: number
  readonly ledgerEventsChecked: number
  readonly transferEventsChecked: number
  readonly serialsChecked: number
  readonly issues: readonly InventoryIntegrityIssue[]
  readonly checkedAt: string
}
export function isInventoryIntegrityRequest(value: unknown): value is InventoryIntegrityRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'warehouseId',
    'maxBalances', 'maxLedgerEvents', 'maxTransferEvents'
  ]) && isInventoryUuid(value.legalEntityId) && isInventoryUuid(value.branchId) &&
    isInventoryUuid(value.warehouseId) &&
    isInventoryInteger(value.maxBalances, 1, 500) &&
    isInventoryInteger(value.maxLedgerEvents, 1, 10_000) &&
    isInventoryInteger(value.maxTransferEvents, 1, 1_000)
}
