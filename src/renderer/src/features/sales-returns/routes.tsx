// src\renderer\src\features\sales-returns\routes.tsx
import { defineRendererFeature } from '../../app/router'
import { registerFeatureTranslations } from '../../i18n'
import en from '../../i18n/sales-returns/en'
import fa from '../../i18n/sales-returns/fa'
import ps from '../../i18n/sales-returns/ps'
let registered = false
export function ensureSalesReturnTranslations(): void {
  if (registered) return
  registerFeatureTranslations('salesReturns', { en, fa, ps })
  registered = true
}
export default defineRendererFeature({ id: 'sales-returns', routes: [
  { path: '/sales-returns', access: 'session', load: () => import('../returns/ReturnsWorkspace') }
] })
