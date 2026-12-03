// src/renderer/src/features/pricing/navigation.ts

import { Banknote } from 'lucide-react'
import { defineNavigationFeature } from '../../app/navigation/types'

export const PRICING_UI_PERMISSIONS = {
  VIEW: 'pricing.view',
  CURRENCIES_VIEW: 'pricing.currencies.view',
  CURRENCIES_CREATE: 'pricing.currencies.create',
  LISTS_MANAGE: 'pricing.lists.manage',
  ITEMS_MANAGE: 'pricing.items.manage'
} as const

export default defineNavigationFeature({
  id: 'pricing',
  order: 40,
  label: { fa: 'مدیریت قیمت‌ها', ps: 'د بیو مدیریت', en: 'Pricing' },
  icon: Banknote,
  items: [
    {
      id: 'pricing-currencies',
      path: '/pricing/currencies',
      label: { fa: 'ارزها', ps: 'اسعار', en: 'Currencies' },
      permission: { code: PRICING_UI_PERMISSIONS.CURRENCIES_VIEW, scope: 'TENANT' }
    },
    {
      id: 'pricing-price-lists',
      path: '/pricing/price-lists',
      label: { fa: 'لیست‌های قیمت', ps: 'د بیو لېستونه', en: 'Price lists' },
      permission: { code: PRICING_UI_PERMISSIONS.VIEW, scope: 'TENANT' }
    },
    {
      id: 'pricing-product-prices',
      path: '/pricing/product-prices',
      label: { fa: 'قیمت اجناس', ps: 'د توکو بیې', en: 'Product prices' },
      permission: { code: PRICING_UI_PERMISSIONS.VIEW, scope: 'TENANT' }
    }
  ]
})
