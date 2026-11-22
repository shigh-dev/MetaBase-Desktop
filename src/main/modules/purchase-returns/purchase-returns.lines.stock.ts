// src\main\modules\purchase-returns\purchase-returns.lines.stock.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { deriveStockBalanceKey } from '../../../shared/contracts/stock-balances'
import { rescaleStockQuantity } from '../inventory/inventory.balances.projection'
import type { PurchaseReturnLineReadinessItem } from '../../../shared/contracts/purchase-return-line-readiness'

type ReturnDocument = Prisma.PurchaseReturnGetPayload<{ include: { lines: true } }>

export async function inspectPurchaseReturnStockReadiness(
  tx: Prisma.TransactionClient, document: ReturnDocument
): Promise<readonly PurchaseReturnLineReadinessItem[]> {
  const items: PurchaseReturnLineReadinessItem[] = []
  const consumed = new Map<string, bigint>()
  for (const line of [...document.lines].sort((a, b) => a.lineNumber - b.lineNumber)) {
    const identity = {
      tenantId: document.tenantId, legalEntityId: document.legalEntityId,
      branchId: document.branchId, warehouseId: line.warehouseId ?? '',
      storageLocationId: null, storageBinId: null, productId: line.productId,
      productVariantId: line.productVariantId, unitId: line.unitId, lotId: null
    }
    const balanceKey = deriveStockBalanceKey(identity)
    const scope = {
      tenantId: document.tenantId, legalEntityId: document.legalEntityId,
      branchId: document.branchId, warehouseId: identity.warehouseId, balanceKey
    }
    const balance = line.warehouseId ? await tx.stockBalance.findUnique({ where: {
      tenantId_legalEntityId_branchId_warehouseId_balanceKey: scope
    } }) : null
    let code: PurchaseReturnLineReadinessItem['stockIssueCode'] = 'INVALID_PROJECTION'
    if (balance && balance.status === 'CURRENT' && balance.sourceLedgerHash === null &&
      balance.quantityScale >= 0 && balance.quantityScale <= 18 &&
      balance.onHandQuantityScaled >= 0n && balance.reservedQuantityScaled >= 0n &&
      balance.availableQuantityScaled >= 0n && balance.quarantinedQuantityScaled >= 0n &&
      balance.damagedQuantityScaled >= 0n &&
      balance.availableQuantityScaled === balance.onHandQuantityScaled -
        balance.reservedQuantityScaled - balance.quarantinedQuantityScaled -
        balance.damagedQuantityScaled) {
      const count = await tx.stockMovement.count({ where: {
        tenantId: document.tenantId, legalEntityId: document.legalEntityId,
        branchId: document.branchId, warehouseId: identity.warehouseId,
        storageLocationId: null, storageBinId: null,
        productId: identity.productId, productVariantId: identity.productVariantId,
        unitId: identity.unitId, lotId: null
      } })
      if (balance.sourceMovementCount !== BigInt(count)) {
        items.push({ lineKey: line.lineKey,
          sourceLineId: line.originalPurchaseInvoiceLineId,
          sourceValid: true, stockReady: false, stockIssueCode: code })
        continue
      }
      const required = rescaleStockQuantity(
        line.returnedQuantityScaled, line.quantityScale, balance.quantityScale
      )
      const key = `${identity.warehouseId}:${balanceKey}`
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
