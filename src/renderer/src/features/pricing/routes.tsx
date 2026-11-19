// src\renderer\src\features\pricing\routes.tsx
import { defineRendererFeature } from '../../app/router'
import { registerFeatureTranslations } from '../../i18n'
import fa from '../../i18n/pricing/fa'
import ps from '../../i18n/pricing/ps'
import en from '../../i18n/pricing/en'

let translationsRegistered = false

export function ensurePricingTranslations(): void {
  if (translationsRegistered) return
  registerFeatureTranslations('pricing', { fa, ps, en })
  translationsRegistered = true
}

export default defineRendererFeature({
  id: 'pricing',
  routes: [
    { path: '/pricing/currencies', access: 'session', load: () => import('./pages/CurrenciesPage') },
    { path: '/pricing/price-lists', access: 'session', load: () => import('./pages/PriceListsPage') },
    { path: '/pricing/price-lists/:priceListId', access: 'session', load: () => import('./pages/PriceListDetailsPage') },
    { path: '/pricing/workbench', access: 'session', load: () => import('./pages/PriceWorkbenchPage') },
    { path: '/pricing/product-fiscal', access: 'session', load: () => import('./pages/ProductFiscalPage') }
  ]
})
