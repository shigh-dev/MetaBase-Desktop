// src/renderer/src/features/products/product-presentation.ts

import { findPresetUnit } from '../../../../shared/contracts/product-presets'
import type { ProductRecord } from '../../../../shared/contracts/products'

export function isPresetProductUnit(product: ProductRecord): boolean {
  return (
    product.baseUnit?.ownerKey === 'SYSTEM:AF-PRESET' &&
    findPresetUnit(product.baseUnit.code) !== undefined
  )
}

export function productUnitLabel(
  product: ProductRecord,
  language: string
): string {
  const unit = product.baseUnit

  if (!unit) return '—'

  const preset = isPresetProductUnit(product)
    ? findPresetUnit(unit.code)
    : undefined

  const locale = language.startsWith('en')
    ? 'en'
    : language.startsWith('ps')
      ? 'ps'
      : 'fa'

  return preset?.names[locale] ?? unit.name
}