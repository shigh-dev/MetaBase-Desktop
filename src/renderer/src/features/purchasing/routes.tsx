// src\renderer\src\features\purchasing\routes.tsx
import { defineRendererFeature } from '../../app/router'
import { registerFeatureTranslations } from '../../i18n'
import fa from '../../i18n/purchasing/fa'
import ps from '../../i18n/purchasing/ps'
import en from '../../i18n/purchasing/en'

let registered = false

export function ensurePurchasingTranslations(): void {
  if (registered) return
  registerFeatureTranslations('purchasing', { fa, ps, en })
  registered = true
}

export default defineRendererFeature({
  id: 'purchasing',
  routes: [
    { path: '/purchasing/orders', access: 'session', load: () => import('./pages/PurchasingPage') },
    { path: '/purchasing/receipts', access: 'session', load: () => import('./pages/PurchasingPage') },
    { path: '/purchasing/invoices', access: 'session', load: () => import('./pages/PurchasingPage') }
  ]
})
