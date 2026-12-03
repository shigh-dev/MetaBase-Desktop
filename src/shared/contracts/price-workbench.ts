// src/shared/contracts/price-workbench.ts

import { isMoneyScale, isNonNegativeScaledIntegerString, isPositiveScaledIntegerString } from './money'
import type { ProductUnitRecord } from './product-details'

export function isWorkbenchQuantity(
  value: string,
  unit: ProductUnitRecord,
  purchase: boolean
): boolean {
  if (
    !isPositiveScaledIntegerString(value) ||
    !isMoneyScale(unit.quantityScale) ||
    unit.status !== 'ACTIVE' ||
    (purchase ? !unit.isPurchaseUnit : !unit.isSalesUnit)
  ) return false

  const amount = BigInt(value)
  const factor = 10n ** BigInt(unit.quantityScale)

  if (
    !unit.allowFractionalQuantity &&
    amount % factor !== 0n
  ) return false

  const minimum = purchase
    ? unit.minimumPurchaseQuantityScaled
    : unit.minimumSaleQuantityScaled

  const maximum = purchase
    ? unit.maximumPurchaseQuantityScaled
    : unit.maximumSaleQuantityScaled

  const step = unit.quantityStepScaled

  if (
    minimum !== null &&
    (
      !isNonNegativeScaledIntegerString(minimum) ||
      amount < BigInt(minimum)
    )
  ) return false

  if (
    maximum !== null &&
    (
      !isNonNegativeScaledIntegerString(maximum) ||
      amount > BigInt(maximum)
    )
  ) return false

  if (
    step !== null &&
    (
      !isPositiveScaledIntegerString(step) ||
      amount % BigInt(step) !== 0n
    )
  ) return false

  return true
}
