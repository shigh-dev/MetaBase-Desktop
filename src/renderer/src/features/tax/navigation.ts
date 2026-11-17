export const FILE_PATH = 'src/renderer/src/features/tax/navigation.ts' as const

import { ReceiptText } from 'lucide-react'
import { defineNavigationFeature } from '../../app/navigation/types'

export const TAX_UI_PERMISSIONS = {
  VIEW: 'tax.view',
  CATEGORIES_VIEW: 'tax.categories.view',
  CATEGORIES_MANAGE: 'tax.categories.manage',
  RATES_VIEW: 'tax.rates.view',
  RATES_MANAGE: 'tax.rates.manage',
  RULES_VIEW: 'tax.rules.view',
  RULES_MANAGE: 'tax.rules.manage',
  EXEMPTIONS_VIEW: 'tax.exemptions.view',
  EXEMPTIONS_MANAGE: 'tax.exemptions.manage',
  CALCULATE: 'tax.calculate'
} as const

export default defineNavigationFeature({
  id: 'tax',
  order: 45,
  label: { fa: 'مالیات', ps: 'مالیات', en: 'Tax' },
  icon: ReceiptText,
  items: [{
    id: 'tax-setup', path: '/tax/setup',
    label: { fa: 'تنظیمات مالیات', ps: 'د مالیاتو تنظیمات', en: 'Tax setup' },
    permission: { code: TAX_UI_PERMISSIONS.VIEW, scope: 'TENANT' }
  }]
})
