// src/renderer/src/features/products/product-presentation.ts

import { findPresetUnit } from '../../../../shared/contracts/product-presets'
import type { ProductUnitReference } from '../../../../shared/contracts/products'

export type ProductUnitPresentation = { baseUnit: (Pick<ProductUnitReference,'name'> & Partial<Pick<ProductUnitReference,'code'|'ownerKey'>>) | null }

export function isPresetProductUnit(product: ProductUnitPresentation): boolean {
  return (
    product.baseUnit?.ownerKey === 'SYSTEM:AF-PRESET' &&
    typeof product.baseUnit.code === 'string' &&
    findPresetUnit(product.baseUnit.code) !== undefined
  )
}

export function productUnitLabel(
  product: ProductUnitPresentation,
  language: string
): string {
  const unit = product.baseUnit

  if (!unit) return '—'

  const preset = unit.code && isPresetProductUnit(product)
    ? findPresetUnit(unit.code)
    : undefined

  const locale = language.startsWith('en')
    ? 'en'
    : language.startsWith('ps')
      ? 'ps'
      : 'fa'

  return preset?.names[locale] ?? unit.name
}