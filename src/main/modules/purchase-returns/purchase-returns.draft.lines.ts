// src/main/modules/purchase-returns/purchase-returns.draft.lines.ts
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { Prisma } from '../../../../generated/prisma/client'
import type { PurchaseReturnActor } from './purchase-returns.permission-definitions'
import type { ResolvedPurchaseReturnLine } from './purchase-returns.policies'

export async function writeDraftPurchaseReturnLines(
  tx: Prisma.TransactionClient, actor: PurchaseReturnActor,
  scope: { readonly legalEntityId: string; readonly branchId: string;
    readonly returnId: string; readonly originalInvoiceId: string },
  lines: readonly ResolvedPurchaseReturnLine[]
): Promise<void> {
  if (lines.length < 1 || lines.length > 100) throw new RpcFault('INVALID_REQUEST')
  const rows: Prisma.PurchaseReturnLineCreateManyInput[] = lines.map((line, index) => ({
      tenantId: actor.tenantId, legalEntityId: scope.legalEntityId,
      branchId: scope.branchId, purchaseReturnId: scope.returnId,
      originalPurchaseInvoiceId: scope.originalInvoiceId,
      originalPurchaseInvoiceLineId: line.originalPurchaseInvoiceLineId,
      warehouseId: line.warehouseId,
      productId: line.productId, productVariantId: line.productVariantId,
      unitId: line.unitId, unitOwnerKey: line.unitOwnerKey,
      currencyCode: line.currencyCode,
      lineKey: line.lineKey, lineNumber: index + 1,
      status: 'DRAFT', reason: line.reason,
      disposition: line.disposition,
      productCodeSnapshot: line.productCodeSnapshot,
      productNameSnapshot: line.productNameSnapshot,
      variantKeySnapshot: line.variantKeySnapshot,
      variantNameSnapshot: line.variantNameSnapshot,
      unitCodeSnapshot: line.unitCodeSnapshot,
      unitNameSnapshot: line.unitNameSnapshot,
      isStockItem: true, requiresStockMovement: true,
      quantityScale: line.quantityScale, baseQuantityScale: line.baseQuantityScale,
      returnedQuantityScaled: line.returnedQuantityScaled,
      returnedBaseQuantityScaled: line.returnedBaseQuantityScaled,
      conversionNumerator: line.conversionNumerator,
      conversionDenominator: line.conversionDenominator,
      originalUnitPriceScaled: line.unitPriceScaled,
      returnUnitPriceScaled: line.unitPriceScaled,
      unitPriceScale: line.unitPriceScale,
      grossAmountMinor: line.grossAmountMinor,
      discountMinor: line.discountMinor, taxableAmountMinor: line.grossAmountMinor - line.discountMinor,
      taxMinor: line.taxMinor, lineTotalMinor: line.lineTotalMinor,
      originalInvoiceCurrencyCode: line.currencyCode,
      createdById: actor.userId, updatedById: actor.userId,
      originDeviceId: actor.deviceId
  }))
  for (let offset = 0; offset < rows.length; offset += 25) {
    const batch = rows.slice(offset, offset + 25)
    const result = await tx.purchaseReturnLine.createMany({ data: batch })
    if (result.count !== batch.length) throw new RpcFault('CONFLICT')
  }
}
