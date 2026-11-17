// src/renderer/src/features/tax/routes.tsx
import { defineRendererFeature } from '../../app/router'
import { registerFeatureTranslations } from '../../i18n'
import fa from '../../i18n/tax/fa'
import ps from '../../i18n/tax/ps'
import en from '../../i18n/tax/en'
let registered = false
export function ensureTaxTranslations(): void {
  if (registered) return
  registerFeatureTranslations('tax', { fa, ps, en })
  registered = true
}
export default defineRendererFeature({
  id: 'tax',
  routes: [{ path: '/tax/setup', access: 'session', load: () => import('./pages/TaxSetupPage') }]
})
