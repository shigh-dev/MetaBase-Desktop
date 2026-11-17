import { Banknote } from 'lucide-react'
import { defineNavigationFeature } from '../../app/navigation/types'

export const PRICING_UI_PERMISSIONS = {
  VIEW: 'pricing.view',
  CURRENCIES_VIEW: 'pricing.currencies.view',
  LISTS_MANAGE: 'pricing.lists.manage',
  ITEMS_MANAGE: 'pricing.items.manage',
  CHANGES_VIEW: 'pricing.changes.view',
  QUOTE: 'pricing.quote.calculate'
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
      id: 'pricing-workbench',
      path: '/pricing/workbench',
      label: { fa: 'محاسبه و تاریخچه قیمت', ps: 'د بیې محاسبه او تاریخچه', en: 'Price workbench' },
      permission: { code: PRICING_UI_PERMISSIONS.VIEW, scope: 'TENANT' }
    },
    {
      id: 'pricing-product-fiscal',
      path: '/pricing/product-fiscal',
      label: { fa: 'قیمت و مالیات محصولات', ps: 'د محصولاتو بیې او مالیات', en: 'Product pricing & tax' },
      permission: { code: PRICING_UI_PERMISSIONS.VIEW, scope: 'TENANT' }
    }
  ]
})
