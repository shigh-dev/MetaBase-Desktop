// src/shared/contracts/inventory-count-policy.ts
import {
  isInventoryCode,
  isInventoryScale,
  INVENTORY_INT64_MAX
} from './inventory-validation'

export const AUTO_COUNT_CODE = 'AUTO'

export function nextCountCode(
  codes: Iterable<string>
): string | null {
  let max = 0n

  for (const code of codes) {
    if (!/^CNT-[0-9]{1,60}$/.test(code)) continue

    const value = BigInt(code.slice(4))

    if (value > max) max = value
  }

  const code =
    `CNT-${(max + 1n).toString().padStart(6, '0')}`

  return isInventoryCode(code)
    ? code
    : null
}

export interface CountQuantityPolicy {
  readonly scale: number
  readonly unitScale: number
  readonly fractional: boolean
  readonly assignmentStep: bigint | null
  readonly unitStep: bigint | null
}

export function validCountMeasurement(
  amount: bigint,
  policy: CountQuantityPolicy
): boolean {
  if (
    amount < 0n ||
    amount > INVENTORY_INT64_MAX ||
    !isInventoryScale(policy.scale) ||
    !isInventoryScale(policy.unitScale) ||
    policy.scale > policy.unitScale
  ) return false

  if (
    !policy.fractional &&
    amount % (10n ** BigInt(policy.scale)) !== 0n
  ) return false

  if (
    policy.assignmentStep !== null &&
    (
      policy.assignmentStep <= 0n ||
      policy.assignmentStep > INVENTORY_INT64_MAX ||
      amount % policy.assignmentStep !== 0n
    )
  ) return false

  if (
    policy.unitStep !== null &&
    (
      policy.unitStep <= 0n ||
      policy.unitStep > INVENTORY_INT64_MAX ||
      (
        amount *
        10n ** BigInt(
          policy.unitScale - policy.scale
        )
      ) % policy.unitStep !== 0n
    )
  ) return false

  return true
}