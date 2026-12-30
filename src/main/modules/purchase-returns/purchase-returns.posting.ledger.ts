// src/main/modules/purchase-returns/purchase-returns.posting.ledger.ts
import { appendStockLedgerMovement } from '../inventory/inventory.stock-ledger.service'
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { isStockMovementDraft } from '../../../shared/contracts/stock-movements'
import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'
import { assertPurchaseReturnStockIssueEligibility } from './purchase-returns.posting.eligibility'
import type { PurchaseReturnActor } from './purchase-returns.permission-definitions'

type ReturnDocument = Prisma.PurchaseReturnGetPayload<{ include: { lines: true } }>
type ReturnLine = ReturnDocument['lines'][number]

export async function postPurchaseReturnIssueLine(
  tx: Prisma.TransactionClient, actor: PurchaseReturnActor,
  document: ReturnDocument, line: ReturnLine, at: Date,
  cost: {totalCostMinor:bigint;costCurrencyCode:string;valuationMethodSnapshot:'WEIGHTED_AVERAGE'}
): Promise<string> {
  if (document.tenantId !== actor.tenantId || document.status !== 'APPROVED' ||
    line.tenantId !== actor.tenantId || line.legalEntityId !== document.legalEntityId ||
    line.branchId !== document.branchId || line.purchaseReturnId !== document.id ||
    line.originalPurchaseInvoiceId !== document.originalPurchaseInvoiceId || !line.warehouseId || line.status !== 'APPROVED' ||
    line.postedAt !== null || line.reversedAt !== null ||
    line.lotNumberSnapshot !== null || line.serialNumberSnapshot !== null ||
    line.expiryDateSnapshot !== null || !line.requiresStockMovement ||
    line.disposition !== 'RETURN_TO_SUPPLIER' ||
    line.returnedQuantityScaled <= 0n || line.returnedBaseQuantityScaled <= 0n ||
    cost.totalCostMinor < 0n || cost.totalCostMinor > 9223372036854775807n ||
    !cost.costCurrencyCode || cost.valuationMethodSnapshot !== 'WEIGHTED_AVERAGE') {
    throw new RpcFault('INVALID_REQUEST')
  }
  const draft: StockMovementDraft = {
    tenantId: actor.tenantId, legalEntityId: document.legalEntityId,
    branchId: document.branchId, warehouseId: line.warehouseId,
    storageLocationId: null, storageBinId: null,
    productId: line.productId, productVariantId: line.productVariantId,
    unitId: line.unitId, lotId: null, serialNumberId: null,
    movementType: 'PURCHASE_RETURN_ISSUE', sourceType: 'PURCHASE_RETURN',
    sourceEventId: document.id, sourceDocumentId: document.id,
    sourceLineKey: line.lineKey, movementIndex: 0,
    sourceAggregateVersion: document.version + 1,
    quantityDeltaScaled: (0n - line.returnedQuantityScaled).toString(),
    quantityScale: line.quantityScale,
    baseQuantityDeltaScaled: (0n - line.returnedBaseQuantityScaled).toString(),
    baseQuantityScale: line.baseQuantityScale,
    conversionNumerator: line.conversionNumerator.toString(),
    conversionDenominator: line.conversionDenominator.toString(),
    occurredAt: at.toISOString(), effectiveAt: at.toISOString()
  }
  if (!isStockMovementDraft(draft)) throw new RpcFault('INVALID_REQUEST')
  await assertPurchaseReturnStockIssueEligibility(tx, draft)
  const { movement: inserted } = await appendStockLedgerMovement(tx, draft, {
    tenantId: actor.tenantId, legalEntityId: document.legalEntityId,
    branchId: document.branchId, warehouseId: line.warehouseId,
    storageLocationId: null, storageBinId: null,
    productId: line.productId, productVariantId: line.productVariantId,
    unitId: line.unitId, lotId: null, serialNumberId: null,
    movementType: 'PURCHASE_RETURN_ISSUE', sourceType: 'PURCHASE_RETURN',
    purchaseReturnId: document.id, purchaseInvoiceId: document.originalPurchaseInvoiceId,
    sourceEventId: document.id, sourceDocumentId: document.id,
    sourceLineKey: line.lineKey, movementIndex: 0,
    sourceAggregateVersion: document.version + 1,
    quantityDeltaScaled: 0n - line.returnedQuantityScaled,
    quantityScale: line.quantityScale,
    baseQuantityDeltaScaled: 0n - line.returnedBaseQuantityScaled,
    baseQuantityScale: line.baseQuantityScale,
    conversionNumerator: line.conversionNumerator,
    conversionDenominator: line.conversionDenominator,
    occurredAt: at, effectiveAt: at, postedAt: at, actorUserId: actor.userId,
    ...cost,
    originDeviceId: actor.deviceId, originBranchId: document.branchId,
    reasonCode: line.reason
  })
  return inserted.id
}
