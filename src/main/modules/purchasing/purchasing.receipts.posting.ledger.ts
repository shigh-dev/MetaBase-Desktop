// src/main/modules/purchasing/purchasing.receipts.posting.ledger.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { isStockMovementDraft } from '../../../shared/contracts/stock-movements'
import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { assertPurchaseReceiptStockEligibilityBatch } from './purchasing.receipts.stock-eligibility'
import { applyInventoryMovementProjection } from '../inventory/inventory.balances.projection'

export interface ReceiptPostingSource {
  readonly id: string
  readonly version: number
  readonly legalEntityId: string
  readonly branchId: string
  readonly warehouseId: string
  readonly physicallyReceivedAt: Date | null
}

export interface ReceiptPostingLine {
  readonly id: string
  readonly lineKey: string
  readonly productId: string
  readonly productVariantId: string
  readonly unitId: string
  readonly storageLocationId: string | null
  readonly storageBinId: string | null
  readonly acceptedQuantityScaled: bigint
  readonly acceptedBaseQuantityScaled: bigint
  readonly quantityScale: number
  readonly baseQuantityScale: number
  readonly conversionNumerator: bigint
  readonly conversionDenominator: bigint
}

function sourceDraft(
  actor: PurchasingActor, receipt: ReceiptPostingSource, line: ReceiptPostingLine,
  now: Date
): StockMovementDraft {
  return {
    tenantId: actor.tenantId, legalEntityId: receipt.legalEntityId,
    branchId: receipt.branchId, warehouseId: receipt.warehouseId,
    storageLocationId: line.storageLocationId, storageBinId: line.storageBinId,
    productId: line.productId, productVariantId: line.productVariantId,
    unitId: line.unitId, lotId: null, serialNumberId: null,
    movementType: 'PURCHASE_RECEIPT', sourceType: 'GOODS_RECEIPT',
    sourceEventId: receipt.id, sourceDocumentId: receipt.id,
    sourceLineKey: line.lineKey, movementIndex: 0,
    sourceAggregateVersion: receipt.version + 1,
    quantityDeltaScaled: line.acceptedQuantityScaled.toString(),
    quantityScale: line.quantityScale,
    baseQuantityDeltaScaled: line.acceptedBaseQuantityScaled.toString(),
    baseQuantityScale: line.baseQuantityScale,
    conversionNumerator: line.conversionNumerator.toString(),
    conversionDenominator: line.conversionDenominator.toString(),
    occurredAt: (receipt.physicallyReceivedAt ?? now).toISOString(),
    effectiveAt: now.toISOString()
  }
}

export async function postPurchaseReceiptLedgerLines(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  receipt: ReceiptPostingSource, lines: readonly ReceiptPostingLine[], now: Date
): Promise<string[]> {
  if (lines.length < 1 || lines.length > 100 ||
    new Set(lines.map(line => line.lineKey)).size !== lines.length) throw new RpcFault('INVALID_REQUEST')
  const drafts = lines.map(line => sourceDraft(actor, receipt, line, now))
  if (!drafts.every(isStockMovementDraft)) throw new RpcFault('INVALID_REQUEST')
  const duplicate = await tx.stockMovement.findFirst({ where: {
    tenantId: actor.tenantId, branchId: receipt.branchId,
    sourceEventId: receipt.id, sourceLineKey: { in: lines.map(line => line.lineKey) }, movementIndex: 0
  }, select: { id: true } })
  if (duplicate) throw new RpcFault('CONFLICT')
  await assertPurchaseReceiptStockEligibilityBatch(tx, drafts, now)
  const result: string[] = []
  for (const [index, line] of lines.entries()) {
    const draft = drafts[index]
    const inserted = await tx.stockMovement.create({ data: {
      tenantId: draft.tenantId, legalEntityId: draft.legalEntityId,
      branchId: draft.branchId, warehouseId: draft.warehouseId,
      storageLocationId: draft.storageLocationId ?? null,
      storageBinId: draft.storageBinId ?? null,
      productId: draft.productId, productVariantId: draft.productVariantId,
      unitId: draft.unitId, lotId: null, serialNumberId: null,
      movementType: 'PURCHASE_RECEIPT', sourceType: 'GOODS_RECEIPT',
      goodsReceiptId: receipt.id,
      sourceEventId: receipt.id, sourceDocumentId: receipt.id,
      sourceLineKey: line.lineKey, movementIndex: 0,
      sourceAggregateVersion: receipt.version + 1,
      quantityDeltaScaled: line.acceptedQuantityScaled,
      quantityScale: line.quantityScale,
      baseQuantityDeltaScaled: line.acceptedBaseQuantityScaled,
      baseQuantityScale: line.baseQuantityScale,
      conversionNumerator: line.conversionNumerator,
      conversionDenominator: line.conversionDenominator,
      occurredAt: new Date(draft.occurredAt), effectiveAt: now,
      actorUserId: actor.userId, originDeviceId: actor.deviceId,
      originBranchId: receipt.branchId
    }, select: { id: true, eventId: true, postedAt: true } })
    await applyInventoryMovementProjection(tx, draft, inserted)
    result.push(inserted.id)
  }
  return result
}

export async function postPurchaseReceiptLedgerLine(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  receipt: ReceiptPostingSource, line: ReceiptPostingLine, now: Date
): Promise<string> {
  return (await postPurchaseReceiptLedgerLines(tx, actor, receipt, [line], now))[0]
}
