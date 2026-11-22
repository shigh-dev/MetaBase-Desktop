// src\renderer\src\features\purchase-returns\routes.tsx
import { defineRendererFeature } from '../../app/router'
import { registerFeatureTranslations } from '../../i18n'
import fa from '../../i18n/purchase-returns/fa'
import ps from '../../i18n/purchase-returns/ps'
import en from '../../i18n/purchase-returns/en'

let registered = false

export function ensurePurchaseReturnTranslations(): void {
  if (registered) return
  registerFeatureTranslations('purchaseReturns', { fa, ps, en })
  registered = true
}

export default defineRendererFeature({
  id: 'purchase-returns',
  routes: [
    { path: '/purchase-returns', access: 'session',
      load: () => import('./pages/PurchaseReturnsPage') }
  ]
})
