import { RpcFault } from '../../platform/ipc/rpc-router'
import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'

export type TrackedSerialState = 'REGISTERED' | 'AVAILABLE' | 'RESERVED' | 'IN_TRANSIT' |
  'SOLD' | 'RETURNED' | 'QUARANTINED' | 'DAMAGED' | 'LOST' | 'SCRAPPED' | 'ARCHIVED'

/** Physical serial movement may only be caused by a posted source-bound stock ledger event. */
export function serialStateAfterMovement(
  before: TrackedSerialState, draft: StockMovementDraft,
  verificationSatisfied: boolean
): TrackedSerialState {
  if (!draft.serialNumberId || !verificationSatisfied) throw new RpcFault('INVALID_REQUEST')
  if (BigInt(draft.baseQuantityDeltaScaled) !==
    (draft.movementType === 'TRANSFER_ISSUE' ? -1n : 1n) *
      (10n ** BigInt(draft.baseQuantityScale))) throw new RpcFault('INVALID_REQUEST')
  if (draft.sourceType !== 'STOCK_TRANSFER') throw new RpcFault('INVALID_REQUEST')
  if (draft.movementType === 'TRANSFER_ISSUE' && before === 'AVAILABLE') return 'IN_TRANSIT'
  if (draft.movementType === 'TRANSFER_RECEIPT' && before === 'IN_TRANSIT') return 'AVAILABLE'
  throw new RpcFault('CONFLICT')
}

/** A lot can be picked only if both quality and shelf-life checks pass. */
export function lotIsPickable(input: {
  status: string
  qualityStatus: string
  isRecallAffected: boolean
  expiresOn: Date | null
  requiresQualityInspection: boolean
}, at: Date): boolean {
  return input.status === 'ACTIVE' && input.qualityStatus === 'RELEASED' &&
    !input.isRecallAffected &&
    (!input.requiresQualityInspection || input.qualityStatus === 'RELEASED') &&
    (input.expiresOn === null || input.expiresOn.getTime() > at.getTime())
}

/** No direct status editor for Lot/Serial; quality and movement workflows own transitions. */
export function assertLotAndSerialConsistent(
  lot: { id: string; tenantId: string; productId: string; productVariantId: string } | null,
  serial: { tenantId: string; productId: string; productVariantId: string; lotId: string | null }
): void {
  if (lot && (lot.id !== serial.lotId || lot.tenantId !== serial.tenantId ||
    lot.productId !== serial.productId || lot.productVariantId !== serial.productVariantId)) {
    throw new RpcFault('CONFLICT')
  }
  if (!lot && serial.lotId !== null) throw new RpcFault('CONFLICT')
}
