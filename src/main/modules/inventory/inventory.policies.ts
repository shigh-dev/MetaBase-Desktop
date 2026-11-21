import {
  convertInventoryQuantityExact,
  isInventoryPositiveInt64,
  isInventoryScale,
  isInventorySignedInt64,
  isInventoryTimestamp
} from '../../../shared/contracts/inventory-validation'
import type { InventoryStockIdentity } from '../../../shared/contracts/inventory-validation'
import type { StockLotQualityStatus, StockLotStatus, SerialNumberStatus } from '../../../shared/contracts/stock-tracking'
import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'
import type { StockReservationStatus } from '../../../shared/contracts/stock-reservations'
import type {
  StockAdjustmentStatus,
  StockCountStatus
} from '../../../shared/contracts/stock-adjustments-counts'

export type InventoryOperation =
  | 'RECEIPT' | 'ISSUE' | 'TRANSFER_RECEIPT' | 'TRANSFER_ISSUE'
  | 'RESERVE' | 'COUNT' | 'REVERSAL'

export interface InventoryPostingContext {
  readonly identity: InventoryStockIdentity
  readonly operation: InventoryOperation
  readonly now: string
  readonly quantityScaled: string
  readonly quantityScale: number
  readonly baseQuantityScaled: string
  readonly baseQuantityScale: number
  readonly conversionNumerator: string
  readonly conversionDenominator: string
  readonly warehouse: {
    readonly id: string
    readonly tenantId: string
    readonly legalEntityId: string
    readonly branchId: string
    readonly status: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'CLOSED' | 'ARCHIVED'
    readonly allowReceiving: boolean
    readonly allowShipping: boolean
    readonly allowTransfers: boolean
    readonly allowReservations: boolean
    readonly requireLocationTracking: boolean
    readonly requireBinTracking: boolean
    readonly isQuarantineWarehouse: boolean
  }
  readonly location: null | {
    readonly id: string
    readonly tenantId: string
    readonly legalEntityId: string
    readonly branchId: string
    readonly warehouseId: string
    readonly status: 'ACTIVE' | 'INACTIVE' | 'BLOCKED' | 'ARCHIVED'
    readonly allowReceiving: boolean
    readonly allowShipping: boolean
    readonly allowPicking: boolean
    readonly allowPutaway: boolean
    readonly allowReservations: boolean
    readonly isQuarantineLocation: boolean
  }
  readonly bin: null | {
    readonly id: string
    readonly tenantId: string
    readonly legalEntityId: string
    readonly branchId: string
    readonly warehouseId: string
    readonly storageLocationId: string
    readonly status: 'ACTIVE' | 'INACTIVE' | 'BLOCKED' | 'QUARANTINE' | 'ARCHIVED'
    readonly allowPicking: boolean
    readonly allowPutaway: boolean
    readonly allowReservations: boolean
    readonly isQuarantineBin: boolean
  }
  readonly product: {
    readonly id: string
    readonly tenantId: string
    readonly kind: 'STOCK_ITEM' | 'NON_STOCK_ITEM' | 'SERVICE' | 'DIGITAL'
    readonly status: 'DRAFT' | 'ACTIVE' | 'SUSPENDED' | 'DISCONTINUED' | 'ARCHIVED'
    readonly trackInventory: boolean
    readonly trackLots: boolean
    readonly trackSerialNumbers: boolean
    readonly requiresExpiryDate: boolean
    readonly allowFractionalQuantity: boolean
    readonly baseUnitId: string | null
  }
  readonly variant: {
    readonly id: string
    readonly tenantId: string
    readonly productId: string
    readonly status: 'DRAFT' | 'ACTIVE' | 'SUSPENDED' | 'DISCONTINUED' | 'ARCHIVED'
  }
  readonly unit: {
    readonly id: string
    readonly tenantId: string | null
    readonly ownerKey: string
    readonly status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED'
  }
  readonly baseUnit: {
    readonly id: string
    readonly tenantId: string | null
    readonly ownerKey: string
    readonly status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED'
  }
  readonly conversion: null | {
    readonly tenantId: string
    readonly productId: string
    readonly fromUnitId: string
    readonly fromUnitOwnerKey: string
    readonly toUnitId: string
    readonly toUnitOwnerKey: string
    readonly status: 'DRAFT' | 'ACTIVE' | 'SUSPENDED' | 'SUPERSEDED' | 'ARCHIVED'
    readonly isExact: boolean
    readonly numerator: string
    readonly denominator: string
    readonly effectiveFrom: string
    readonly effectiveUntil: string | null
  }
  readonly productUnit: {
    readonly tenantId: string
    readonly productId: string
    readonly productVariantId: string | null
    readonly unitId: string
    readonly unitOwnerKey: string
    readonly status: 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED'
    readonly isStockUnit: boolean
    readonly allowFractionalQuantity: boolean
    readonly quantityScale: number
    readonly quantityStepScaled: string | null
  }
  readonly lot: null | {
    readonly id: string
    readonly tenantId: string
    readonly productId: string
    readonly productVariantId: string
    readonly warehouseId: string | null
    readonly status: StockLotStatus
    readonly qualityStatus: StockLotQualityStatus
    readonly expiresOn: string | null
    readonly isRecallAffected: boolean
  }
  readonly serial: null | {
    readonly id: string
    readonly tenantId: string
    readonly productId: string
    readonly productVariantId: string
    readonly lotId: string | null
    readonly status: SerialNumberStatus
    readonly requiresVerification: boolean
    readonly isVerified: boolean
  }
}

export type InventoryPolicyFailure =
  | 'SCOPE_MISMATCH' | 'WAREHOUSE_UNAVAILABLE' | 'LOCATION_REQUIRED'
  | 'LOCATION_UNAVAILABLE' | 'BIN_REQUIRED' | 'BIN_UNAVAILABLE'
  | 'OPERATION_DISABLED' | 'PRODUCT_UNAVAILABLE' | 'VARIANT_UNAVAILABLE'
  | 'UNIT_UNAVAILABLE' | 'INVALID_QUANTITY' | 'CONVERSION_MISMATCH'
  | 'LOT_REQUIRED' | 'LOT_INVALID' | 'LOT_NOT_RELEASED' | 'LOT_EXPIRED'
  | 'SERIAL_REQUIRED' | 'SERIAL_INVALID' | 'SERIAL_UNAVAILABLE'
  | 'QUARANTINED_STOCK'

export type InventoryEligibility =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: InventoryPolicyFailure }

const eligible: InventoryEligibility = { ok: true }
function fail(code: InventoryPolicyFailure): InventoryEligibility { return { ok: false, code } }

const receiptOperations: readonly InventoryOperation[] = ['RECEIPT', 'TRANSFER_RECEIPT']
const issueOperations: readonly InventoryOperation[] = ['ISSUE', 'TRANSFER_ISSUE']

/**
 * Pure fail-closed eligibility preflight. No database queries or permissions are implied.
 * Callers MUST load all records under a single tenant/branch scope and recheck them in
 * the serializable posting transaction, alongside source approval and balance checks.
 */
export function checkInventoryPostingEligibility(input: InventoryPostingContext): InventoryEligibility {
  const { identity: id, warehouse: wh, location, bin, product, variant, unit, baseUnit, conversion, productUnit, lot, serial } = input
  if (wh.tenantId !== product.tenantId || wh.tenantId !== variant.tenantId ||
    wh.tenantId !== productUnit.tenantId ||
    (unit.tenantId !== null && unit.tenantId !== wh.tenantId) ||
    wh.id !== id.warehouseId || wh.legalEntityId !== id.legalEntityId ||
    wh.branchId !== id.branchId || product.id !== id.productId ||
    variant.id !== id.productVariantId || variant.productId !== product.id ||
    unit.id !== id.unitId || productUnit.unitId !== unit.id ||
    productUnit.unitOwnerKey !== unit.ownerKey ||
    baseUnit.id !== product.baseUnitId || baseUnit.status !== 'ACTIVE' ||
    (baseUnit.tenantId !== null && baseUnit.tenantId !== wh.tenantId) ||
    productUnit.productId !== product.id ||
    (productUnit.productVariantId !== null && productUnit.productVariantId !== variant.id)) {
    return fail('SCOPE_MISMATCH')
  }
  if (wh.status !== 'ACTIVE') return fail('WAREHOUSE_UNAVAILABLE')
  if (wh.requireLocationTracking && !id.storageLocationId) return fail('LOCATION_REQUIRED')
  if (wh.requireBinTracking && !id.storageBinId) return fail('BIN_REQUIRED')
  if (id.storageBinId && !id.storageLocationId) return fail('SCOPE_MISMATCH')
  if (id.storageLocationId) {
    if (!location || location.id !== id.storageLocationId ||
      location.tenantId !== wh.tenantId || location.legalEntityId !== wh.legalEntityId ||
      location.branchId !== wh.branchId || location.warehouseId !== wh.id) return fail('SCOPE_MISMATCH')
    if (location.status !== 'ACTIVE') return fail('LOCATION_UNAVAILABLE')
  } else if (location) return fail('SCOPE_MISMATCH')
  if (id.storageBinId) {
    if (!bin || !location || bin.id !== id.storageBinId ||
      bin.tenantId !== wh.tenantId || bin.legalEntityId !== wh.legalEntityId ||
      bin.branchId !== wh.branchId || bin.warehouseId !== wh.id ||
      bin.storageLocationId !== location.id) return fail('SCOPE_MISMATCH')
    if (bin.status !== 'ACTIVE') return fail('BIN_UNAVAILABLE')
  } else if (bin) return fail('SCOPE_MISMATCH')

  const isReceipt = receiptOperations.includes(input.operation)
  const isIssue = issueOperations.includes(input.operation)
  const isReservation = input.operation === 'RESERVE'
  if (isReceipt && (!wh.allowReceiving || (input.operation === 'TRANSFER_RECEIPT' && !wh.allowTransfers) ||
    (location !== null && (!location.allowReceiving || !location.allowPutaway)) ||
    (bin !== null && !bin.allowPutaway))) return fail('OPERATION_DISABLED')
  if (isIssue && (!wh.allowShipping || (input.operation === 'TRANSFER_ISSUE' && !wh.allowTransfers) ||
    (location !== null && (!location.allowShipping || !location.allowPicking)) ||
    (bin !== null && !bin.allowPicking))) return fail('OPERATION_DISABLED')
  if (isReservation && (!wh.allowReservations ||
    (location !== null && !location.allowReservations) ||
    (bin !== null && !bin.allowReservations))) return fail('OPERATION_DISABLED')
  if ((isIssue || isReservation) && (wh.isQuarantineWarehouse ||
    location?.isQuarantineLocation || bin?.isQuarantineBin)) return fail('QUARANTINED_STOCK')

  if (product.kind !== 'STOCK_ITEM' || !product.trackInventory ||
    product.status !== 'ACTIVE' || !product.baseUnitId) return fail('PRODUCT_UNAVAILABLE')
  if (variant.status !== 'ACTIVE') return fail('VARIANT_UNAVAILABLE')
  if (unit.status !== 'ACTIVE' || productUnit.status !== 'ACTIVE' ||
    !productUnit.isStockUnit || productUnit.quantityScale !== input.quantityScale) {
    return fail('UNIT_UNAVAILABLE')
  }
  if (!isInventorySignedInt64(input.quantityScaled) ||
    !isInventorySignedInt64(input.baseQuantityScaled) ||
    !isInventoryScale(input.quantityScale) || !isInventoryScale(input.baseQuantityScale) ||
    input.quantityScaled === '0' || input.baseQuantityScaled === '0') return fail('INVALID_QUANTITY')
  const signedQuantity = BigInt(input.quantityScaled)
  if (((isReceipt || isReservation) && signedQuantity < 0n) ||
    (isIssue && signedQuantity > 0n)) return fail('INVALID_QUANTITY')
  if (!isInventoryTimestamp(input.now)) return fail('CONVERSION_MISMATCH')
  if (unit.id === baseUnit.id) {
    if (conversion !== null || input.conversionNumerator !== '1' ||
      input.conversionDenominator !== '1') return fail('CONVERSION_MISMATCH')
  } else {
    if (!conversion || conversion.tenantId !== wh.tenantId ||
      conversion.productId !== product.id || conversion.status !== 'ACTIVE' ||
      !conversion.isExact || conversion.fromUnitId !== unit.id ||
      conversion.fromUnitOwnerKey !== unit.ownerKey ||
      conversion.toUnitId !== baseUnit.id ||
      conversion.toUnitOwnerKey !== baseUnit.ownerKey ||
      conversion.numerator !== input.conversionNumerator ||
      conversion.denominator !== input.conversionDenominator ||
      !isInventoryTimestamp(conversion.effectiveFrom) ||
      Date.parse(conversion.effectiveFrom) > Date.parse(input.now) ||
      (conversion.effectiveUntil !== null &&
        (!isInventoryTimestamp(conversion.effectiveUntil) ||
          Date.parse(conversion.effectiveUntil) <= Date.parse(input.now)))) {
      return fail('CONVERSION_MISMATCH')
    }
  }
  const converted = convertInventoryQuantityExact({
    quantityScaled: input.quantityScaled,
    quantityScale: input.quantityScale,
    baseQuantityScale: input.baseQuantityScale,
    numerator: input.conversionNumerator,
    denominator: input.conversionDenominator
  })
  if (converted === null || converted !== input.baseQuantityScaled) return fail('CONVERSION_MISMATCH')
  const absolute = BigInt(input.quantityScaled) < 0n
    ? -BigInt(input.quantityScaled) : BigInt(input.quantityScaled)
  const baseAbsolute = BigInt(input.baseQuantityScaled) < 0n
    ? -BigInt(input.baseQuantityScaled) : BigInt(input.baseQuantityScaled)
  if ((!productUnit.allowFractionalQuantity && absolute % (10n ** BigInt(input.quantityScale)) !== 0n) ||
    (!product.allowFractionalQuantity && baseAbsolute % (10n ** BigInt(input.baseQuantityScale)) !== 0n) ||
    (productUnit.quantityStepScaled !== null &&
      (!isInventoryPositiveInt64(productUnit.quantityStepScaled) ||
        absolute % BigInt(productUnit.quantityStepScaled) !== 0n))) return fail('INVALID_QUANTITY')

  if (product.trackLots && (!lot || !id.lotId)) return fail('LOT_REQUIRED')
  if (id.lotId !== undefined && id.lotId !== null) {
    if (!lot || lot.id !== id.lotId || lot.tenantId !== wh.tenantId ||
      lot.productId !== product.id || lot.productVariantId !== variant.id ||
      (lot.warehouseId !== null && lot.warehouseId !== wh.id)) return fail('LOT_INVALID')
    if (isIssue || isReservation || input.operation === 'TRANSFER_ISSUE') {
      if (lot.status !== 'ACTIVE' || lot.qualityStatus !== 'RELEASED' || lot.isRecallAffected) {
        return fail('LOT_NOT_RELEASED')
      }
      if (product.requiresExpiryDate && lot.expiresOn === null) return fail('LOT_EXPIRED')
      if (lot.expiresOn !== null && (!isInventoryTimestamp(lot.expiresOn) ||
        Date.parse(lot.expiresOn) <= Date.parse(input.now))) return fail('LOT_EXPIRED')
    }
  } else if (lot) return fail('SCOPE_MISMATCH')

  if (product.trackSerialNumbers && (!serial || !id.serialNumberId)) return fail('SERIAL_REQUIRED')
  if (id.serialNumberId !== undefined && id.serialNumberId !== null) {
    if (!serial || serial.id !== id.serialNumberId || serial.tenantId !== wh.tenantId ||
      serial.productId !== product.id || serial.productVariantId !== variant.id ||
      serial.lotId !== (id.lotId ?? null)) return fail('SERIAL_INVALID')
    if (baseAbsolute !== 10n ** BigInt(input.baseQuantityScale)) return fail('INVALID_QUANTITY')
    if (serial.requiresVerification && !serial.isVerified) return fail('SERIAL_UNAVAILABLE')
    if ((isIssue || isReservation) && serial.status !== 'AVAILABLE') return fail('SERIAL_UNAVAILABLE')
  } else if (serial) return fail('SCOPE_MISMATCH')
  return eligible
}

/** Movement sign and identifier consistency. Reversal opposite-sign checks require DB lookup. */
export function movementIsSourceBound(movement: StockMovementDraft): boolean {
  return movement.sourceEventId.length > 0 && movement.sourceLineKey.length > 0 &&
    movement.sourceDocumentId.length > 0 &&
    (movement.movementType !== 'REVERSAL' || Boolean(movement.reversesMovementId))
}

const reservationTransitions: Readonly<Record<StockReservationStatus, readonly StockReservationStatus[]>> = {
  PENDING: ['ACTIVE', 'CANCELLED', 'EXPIRED'],
  ACTIVE: ['PARTIALLY_FULFILLED', 'FULFILLED', 'RELEASED', 'CANCELLED', 'EXPIRED'],
  PARTIALLY_FULFILLED: ['FULFILLED', 'RELEASED', 'CANCELLED', 'EXPIRED'],
  FULFILLED: [], RELEASED: [], EXPIRED: [], CANCELLED: []
}

const adjustmentTransitions: Readonly<Record<StockAdjustmentStatus, readonly StockAdjustmentStatus[]>> = {
  DRAFT: ['PENDING_APPROVAL', 'CANCELLED'],
  PENDING_APPROVAL: ['APPROVED', 'REJECTED', 'CANCELLED'],
  APPROVED: ['POSTED', 'CANCELLED'],
  POSTED: [], REJECTED: [], CANCELLED: []
}

const countTransitions: Readonly<Record<StockCountStatus, readonly StockCountStatus[]>> = {
  DRAFT: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['SUBMITTED', 'CANCELLED'],
  SUBMITTED: ['APPROVED', 'CANCELLED'],
  APPROVED: ['POSTED', 'CANCELLED'],
  POSTED: [], CANCELLED: []
}

export function canTransitionInventoryReservation(from: StockReservationStatus, to: StockReservationStatus): boolean {
  return reservationTransitions[from]?.includes(to) === true
}

export function canTransitionInventoryAdjustment(from: StockAdjustmentStatus, to: StockAdjustmentStatus): boolean {
  return adjustmentTransitions[from]?.includes(to) === true
}

export function canTransitionInventoryCount(from: StockCountStatus, to: StockCountStatus): boolean {
  return countTransitions[from]?.includes(to) === true
}
