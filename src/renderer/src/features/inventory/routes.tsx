import { defineRendererFeature } from '../../app/router'
import { registerFeatureTranslations } from '../../i18n'
import fa from '../../i18n/inventory/fa'
import ps from '../../i18n/inventory/ps'
import en from '../../i18n/inventory/en'

let translationsRegistered = false

export function ensureInventoryTranslations(): void {
  if (translationsRegistered) return
  registerFeatureTranslations('inventory', { fa, ps, en })
  translationsRegistered = true
}

export default defineRendererFeature({
  id: 'inventory',
  routes: [{ path: '/inventory', access: 'session',
    load: () => import('../products/components/ProductCenterLegacyRedirect') }]
})
