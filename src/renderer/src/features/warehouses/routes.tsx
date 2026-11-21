import { defineRendererFeature } from '../../app/router'
import { registerFeatureTranslations } from '../../i18n'
import fa from '../../i18n/warehouses/fa'
import ps from '../../i18n/warehouses/ps'
import en from '../../i18n/warehouses/en'

let translationsRegistered = false

export function ensureWarehouseTranslations(): void {
  if (translationsRegistered) return
  registerFeatureTranslations('warehouses', { fa, ps, en })
  translationsRegistered = true
}

export default defineRendererFeature({
  id: 'warehouses',
  routes: [
    {
      path: '/warehouses',
      access: 'session',
      load: () => import('./pages/WarehousesPage')
    }
  ]
})
