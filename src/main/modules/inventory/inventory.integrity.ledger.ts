// src/main/modules/inventory/inventory.integrity.ledger.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { InventoryIntegrityRequest, InventoryIntegrityIssue } from '../../../shared/contracts/inventory-integrity'
import { deriveStockBalanceKey } from '../../../shared/contracts/stock-balances'
import { calculateInventoryReservedBatch, rescaleStockQuantity } from './inventory.balances.projection'

export interface InventoryLedgerIntegrityReport {
  readonly complete: boolean
  readonly balancesChecked: number
  readonly ledgerEventsChecked: number
  readonly issues: readonly InventoryIntegrityIssue[]
}

export async function verifyInventoryWarehouseLedger(
  tx: Prisma.TransactionClient, tenantId: string,
  request: InventoryIntegrityRequest
): Promise<InventoryLedgerIntegrityReport> {
  const scope = { tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, warehouseId: request.warehouseId }
  const [balances, events] = await Promise.all([
    tx.stockBalance.findMany({ where: scope, orderBy: { id: 'asc' },
      take: request.maxBalances + 1, select: {
        id: true, tenantId: true, legalEntityId: true, branchId: true,
        warehouseId: true, storageLocationId: true, storageBinId: true,
        productId: true, productVariantId: true, unitId: true, lotId: true,
        balanceKey: true, status: true, quantityScale: true,
        onHandQuantityScaled: true, reservedQuantityScaled: true,
        availableQuantityScaled: true, quarantinedQuantityScaled: true,
        damagedQuantityScaled: true, sourceMovementCount: true
      } }),
    tx.stockMovement.findMany({ where: scope, orderBy: [
      { postedAt: 'asc' }, { id: 'asc' }], take: request.maxLedgerEvents + 1,
      select: { id: true, tenantId: true, legalEntityId: true, branchId: true,
        warehouseId: true, storageLocationId: true, storageBinId: true,
        productId: true, productVariantId: true, unitId: true, lotId: true,
        quantityDeltaScaled: true, quantityScale: true }
    })
  ])
  const issues: InventoryIntegrityIssue[] = []
  const balanceTruncated = balances.length > request.maxBalances
  const eventTruncated = events.length > request.maxLedgerEvents
  if (balanceTruncated) issues.push({ code: 'BALANCES_TRUNCATED',
    resourceType: 'STOCK_BALANCE', resourceId: null })
  if (eventTruncated) issues.push({ code: 'LEDGER_TRUNCATED',
    resourceType: 'STOCK_MOVEMENT', resourceId: null })
  if (balanceTruncated || eventTruncated) return {
    complete: false, balancesChecked: Math.min(balances.length, request.maxBalances),
    ledgerEventsChecked: Math.min(events.length, request.maxLedgerEvents), issues }

  const byKey = new Map<string, { quantity: bigint; count: bigint; scale: number }>()
  const indexed = new Map(balances.map((b) => [b.balanceKey, b]))
  for (const event of events) {
    const key = deriveStockBalanceKey(event)
    const entry = byKey.get(key)
    const scale = indexed.get(key)?.quantityScale ?? entry?.scale ?? event.quantityScale
    const delta = rescaleStockQuantity(event.quantityDeltaScaled, event.quantityScale, scale)
    byKey.set(key, { quantity: (entry?.quantity ?? 0n) + delta,
      count: (entry?.count ?? 0n) + 1n, scale })
  }
  const reservedByBalance = await calculateInventoryReservedBatch(tx, balances)
  for (const balance of balances) {
    const computed = byKey.get(balance.balanceKey)
    if (balance.status !== 'CURRENT') issues.push({ code: 'BALANCE_NON_CURRENT',
      resourceType: 'STOCK_BALANCE', resourceId: balance.id })
    if (!computed) issues.push({ code: 'BALANCE_WITHOUT_LEDGER',
      resourceType: 'STOCK_BALANCE', resourceId: balance.id })
    else {
      if (balance.sourceMovementCount !== computed.count)
        issues.push({ code: 'BALANCE_MOVEMENT_COUNT_MISMATCH',
          resourceType: 'STOCK_BALANCE', resourceId: balance.id })
      if (balance.onHandQuantityScaled !== computed.quantity)
        issues.push({ code: 'BALANCE_QUANTITY_MISMATCH',
          resourceType: 'STOCK_BALANCE', resourceId: balance.id })
    }
    if (balance.onHandQuantityScaled < 0n || balance.availableQuantityScaled < 0n)
      issues.push({ code: 'BALANCE_NEGATIVE', resourceType: 'STOCK_BALANCE',
        resourceId: balance.id })
    const expectedAvailable = balance.onHandQuantityScaled - balance.reservedQuantityScaled -
      balance.quarantinedQuantityScaled - balance.damagedQuantityScaled
    if (balance.availableQuantityScaled !== expectedAvailable)
      issues.push({ code: 'BALANCE_AVAILABLE_MISMATCH',
        resourceType: 'STOCK_BALANCE', resourceId: balance.id })
    const reserved = reservedByBalance.get(balance.id)
    if (balance.reservedQuantityScaled !== reserved)
      issues.push({ code: 'BALANCE_RESERVATION_MISMATCH',
        resourceType: 'STOCK_BALANCE', resourceId: balance.id })
  }
  for (const [key] of byKey) if (!indexed.has(key)) {
    issues.push({ code: 'BALANCE_MISSING', resourceType: 'STOCK_MOVEMENT',
      resourceId: null })
  }
  return { complete: issues.length <= 100, balancesChecked: balances.length,
    ledgerEventsChecked: events.length, issues: issues.slice(0, 100) }
}
