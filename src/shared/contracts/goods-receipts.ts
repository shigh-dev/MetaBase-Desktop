// Repo: src/shared/contracts/goods-receipts.ts
import { isPurchaseNonnegativeInt64 } from './purchasing-validation'
import type { PurchaseCurrency } from './purchasing-validation'

export const GOODS_RECEIPT_STATUSES = [
  'DRAFT', 'IN_PROGRESS', 'PENDING_INSPECTION', 'PENDING_APPROVAL',
  'APPROVED', 'PARTIALLY_POSTED', 'POSTED', 'REJECTED', 'CANCELLED'
] as const
export type GoodsReceiptStatus = (typeof GOODS_RECEIPT_STATUSES)[number]

export const GOODS_RECEIPT_CONDITIONS = [
  'GOOD', 'PARTIALLY_DAMAGED', 'DAMAGED', 'QUARANTINED', 'REJECTED'
] as const
export type GoodsReceiptCondition = (typeof GOODS_RECEIPT_CONDITIONS)[number]

export interface GoodsReceiptLineQuantities {
  readonly lineKey: string
  readonly currencyCode: PurchaseCurrency
  readonly quantityScale: number
  readonly baseQuantityScale: number
  readonly physicallyReceivedQuantityScaled: string
  readonly acceptedQuantityScaled: string
  readonly rejectedQuantityScaled: string
  readonly damagedQuantityScaled: string
  readonly quarantinedQuantityScaled: string
  readonly condition: GoodsReceiptCondition
  readonly qualityInspectionPassed: boolean | null
}

/** True only when no quantity is unaccounted for. Caller still verifies the PO and DB. */
export function isReceiptQuantitiesBalanced(line: GoodsReceiptLineQuantities): boolean {
  try {
    const values = [line.physicallyReceivedQuantityScaled, line.acceptedQuantityScaled,
      line.rejectedQuantityScaled, line.damagedQuantityScaled,
      line.quarantinedQuantityScaled]
    if (values.some((v) => !isPurchaseNonnegativeInt64(v))) return false
    const nums = values.map(BigInt)
    return nums[0] === nums[1] + nums[2] + nums[3] + nums[4]
  } catch {
    return false
  }
}

/** Only a basic pure prerequisite; NEVER sufficient authority to post stock. */
export function hasBasicGoodConditionReceiptQuantities(line: GoodsReceiptLineQuantities): boolean {
  return isReceiptQuantitiesBalanced(line) &&
    line.condition === 'GOOD' && line.qualityInspectionPassed === true &&
    BigInt(line.acceptedQuantityScaled) > 0n &&
    line.rejectedQuantityScaled === '0' && line.damagedQuantityScaled === '0' &&
    line.quarantinedQuantityScaled === '0'
}
