// src/main/modules/inventory/inventory.integrity.serials.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { InventoryIntegrityRequest, InventoryIntegrityIssue } from '../../../shared/contracts/inventory-integrity'

export interface SerialIntegrityReport {
  readonly complete: boolean
  readonly scanned: number
  readonly issues: readonly InventoryIntegrityIssue[]
}

export async function verifyInventoryWarehouseSerials(
  tx: Prisma.TransactionClient, tenantId: string, request: InventoryIntegrityRequest
): Promise<SerialIntegrityReport> {
  const scope = { tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, warehouseId: request.warehouseId }
  const [warehouse, serials] = await Promise.all([
    tx.warehouse.findFirst({ where: { tenantId: scope.tenantId, legalEntityId: scope.legalEntityId,
        branchId: scope.branchId, id: request.warehouseId },
      select: { requireLocationTracking: true, requireBinTracking: true,
        isQuarantineWarehouse: true } }),
    tx.serialNumber.findMany({ where: scope,
      select: { id: true, status: true, storageLocationId: true,
        storageBinId: true, lastMovementId: true, lastMovementEventId: true,
        productId: true, productVariantId: true },
      orderBy: { id: 'asc' }, take: request.maxBalances + 1 })
  ])
  if (!warehouse) throw new Error('INVENTORY_INTEGRITY_UNKNOWN_WAREHOUSE')
  if (serials.length > request.maxBalances) {
    return { complete: false, scanned: request.maxBalances, issues: [{
      code: 'SERIALS_TRUNCATED', resourceType: 'SERIAL_NUMBER', resourceId: null
    }] }
  }
  const issues: InventoryIntegrityIssue[] = []
  const ids = [...new Set(serials.map(row => row.lastMovementId)
    .filter((id): id is string => id !== null))]
  const movements = new Map<string, {
    id: string; eventId: string; movementType: string; serialNumberId: string | null;
    productId: string; productVariantId: string
  }>()
  for (let offset = 0; offset < ids.length; offset += 200) {
    const rows = await tx.stockMovement.findMany({
      where: { tenantId, id: { in: ids.slice(offset, offset + 200) } },
      select: { id: true, eventId: true, movementType: true,
        serialNumberId: true, productId: true, productVariantId: true }
    })
    for (const row of rows) movements.set(row.id, row)
  }
  for (const serial of serials) {
    const isTransit = serial.status === 'IN_TRANSIT'
    const isAvailable = serial.status === 'AVAILABLE'
    if (serial.storageBinId && !serial.storageLocationId ||
      isTransit && (serial.storageLocationId !== null || serial.storageBinId !== null) ||
      isAvailable && ((warehouse.requireLocationTracking && !serial.storageLocationId) ||
        (warehouse.requireBinTracking && !serial.storageBinId) ||
        warehouse.isQuarantineWarehouse)) {
      issues.push({ code: 'SERIAL_LOCATION_INCONSISTENT',
        resourceType: 'SERIAL_NUMBER', resourceId: serial.id })
    }
    if (serial.lastMovementId || serial.lastMovementEventId) {
      const movement = serial.lastMovementId ? movements.get(serial.lastMovementId) : undefined
      if (!movement || !serial.lastMovementId || !serial.lastMovementEventId ||
        movement.id !== serial.lastMovementId ||
        movement.serialNumberId !== serial.id || movement.productId !== serial.productId ||
        movement.productVariantId !== serial.productVariantId ||
        movement.eventId !== serial.lastMovementEventId ||
        isTransit && movement.movementType !== 'TRANSFER_ISSUE' ||
        isAvailable && movement.movementType === 'TRANSFER_ISSUE') {
        issues.push({ code: 'SERIAL_MOVEMENT_MISMATCH',
          resourceType: 'SERIAL_NUMBER', resourceId: serial.id })
      }
    }
  }
  return { complete: issues.length <= 100, scanned: serials.length, issues: issues.slice(0, 100) }
}
