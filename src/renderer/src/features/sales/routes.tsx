// src\renderer\src\features\sales\routes.tsx
import { defineRendererFeature } from '../../app/router'
import { registerFeatureTranslations } from '../../i18n'
import en from '../../i18n/sales/en'
import fa from '../../i18n/sales/fa'
import ps from '../../i18n/sales/ps'

let registered = false
export function ensureSalesTranslations(): void {
  if (registered) return
  registerFeatureTranslations('sales', { fa, ps, en })
  registered = true
}

export default defineRendererFeature({
  id: 'sales',
  routes: [
    { path: '/sales/orders', access: 'session', load: () => import('./pages/SalesPage') },
    { path: '/sales/deliveries', access: 'session', load: () => import('./pages/SalesPage') },
    { path: '/sales/invoices', access: 'session', load: () => import('./pages/SalesPage') }
  ]
})
