// src/main/modules/purchase-returns/purchase-returns.lines.stock.ts
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { Prisma } from '../../../../generated/prisma/client'
import { deriveStockBalanceKey } from '../../../shared/contracts/stock-balances'
import { rescaleStockQuantity } from '../inventory/inventory.balances.projection'
import type { PurchaseReturnLineReadinessItem } from '../../../shared/contracts/purchase-return-line-readiness'

type ReturnDocument = Prisma.PurchaseReturnGetPayload<{ include: { lines: true } }>

export async function inspectPurchaseReturnStockReadiness(
  tx: Prisma.TransactionClient, document: ReturnDocument
): Promise<readonly PurchaseReturnLineReadinessItem[]> {
  if (document.lines.length < 1 || document.lines.length > 100 || document.lines.some(line =>
    line.tenantId !== document.tenantId || line.legalEntityId !== document.legalEntityId ||
    line.branchId !== document.branchId || line.purchaseReturnId !== document.id)) throw new RpcFault('CONFLICT')
  const items: PurchaseReturnLineReadinessItem[] = []
  const consumed = new Map<string, bigint>()
  const scope = { tenantId: document.tenantId, legalEntityId: document.legalEntityId,
    branchId: document.branchId }
  const identityKey = (row: { warehouseId: string; productId: string; productVariantId: string; unitId: string }) =>
    JSON.stringify([row.warehouseId, row.productId, row.productVariantId, row.unitId])
  const identities = new Map(document.lines.filter(line => line.warehouseId !== null).map(line => {
    const identity = { warehouseId: line.warehouseId!, productId: line.productId,
      productVariantId: line.productVariantId, unitId: line.unitId }
    return [identityKey(identity), identity] as const
  }))
  const keys = [...identities.values()].map(identity => ({
    warehouseId: identity.warehouseId,
    balanceKey: deriveStockBalanceKey({ ...scope, ...identity,
      storageLocationId: null, storageBinId: null, lotId: null })
  }))
  const [balanceRows, movementRows] = keys.length ? await Promise.all([
    tx.stockBalance.findMany({ where: { ...scope, OR: keys }, take: keys.length + 1 }),
    tx.stockMovement.groupBy({ by: ['warehouseId', 'productId', 'productVariantId', 'unitId'],
      where: { ...scope, storageLocationId: null, storageBinId: null, lotId: null,
        OR: [...identities.values()] }, _count: { _all: true } })
  ]) : [[], []]
  if (balanceRows.length > keys.length) throw new RpcFault('CONFLICT')
  const balances = new Map(balanceRows.map(row => [JSON.stringify([row.warehouseId, row.balanceKey]), row]))
  const movementCounts = new Map(movementRows.map(row => [identityKey(row), row._count._all]))
  for (const line of [...document.lines].sort((a, b) => a.lineNumber - b.lineNumber)) {
    const identity = { ...scope, warehouseId: line.warehouseId ?? '',
      productId: line.productId, productVariantId: line.productVariantId,
      unitId: line.unitId, storageLocationId: null, storageBinId: null, lotId: null }
    const key = JSON.stringify([identity.warehouseId, deriveStockBalanceKey(identity)])
    const balance = balances.get(key) ?? null
    let code: PurchaseReturnLineReadinessItem['stockIssueCode'] = 'INVALID_PROJECTION'
    if (balance && balance.productId === identity.productId && balance.productVariantId === identity.productVariantId &&
      balance.unitId === identity.unitId && balance.storageLocationId === null && balance.storageBinId === null && balance.lotId === null &&
      balance.status === 'CURRENT' && balance.sourceLedgerHash === null &&
      balance.quantityScale >= 0 && balance.quantityScale <= 18 &&
      balance.onHandQuantityScaled >= 0n && balance.reservedQuantityScaled >= 0n &&
      balance.availableQuantityScaled >= 0n && balance.quarantinedQuantityScaled >= 0n &&
      balance.damagedQuantityScaled >= 0n &&
      balance.availableQuantityScaled === balance.onHandQuantityScaled -
        balance.reservedQuantityScaled - balance.quarantinedQuantityScaled -
        balance.damagedQuantityScaled) {
      if (balance.sourceMovementCount !== BigInt(movementCounts.get(identityKey(identity)) ?? 0)) {
        items.push({ lineKey: line.lineKey,
          sourceLineId: line.originalPurchaseInvoiceLineId,
          sourceValid: true, stockReady: false, stockIssueCode: code })
        continue
      }
      const required = rescaleStockQuantity(
        line.returnedQuantityScaled, line.quantityScale, balance.quantityScale
      )
      const total = (consumed.get(key) ?? 0n) + required
      consumed.set(key, total)
      code = total <= balance.availableQuantityScaled ? 'READY' : 'INSUFFICIENT_AVAILABLE'
    }
    items.push({ lineKey: line.lineKey,
      sourceLineId: line.originalPurchaseInvoiceLineId,
      sourceValid: true, stockReady: code === 'READY', stockIssueCode: code })
  }
  return items
}
