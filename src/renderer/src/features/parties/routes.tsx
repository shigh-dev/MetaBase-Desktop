import { defineRendererFeature } from '../../app/router'
import { registerFeatureTranslations } from '../../i18n'
import fa from '../../i18n/parties/fa'
import ps from '../../i18n/parties/ps'
import en from '../../i18n/parties/en'

let translationsRegistered = false

export function ensurePartiesTranslations(): void {
  if (translationsRegistered) return
  registerFeatureTranslations('parties', { fa, ps, en })
  translationsRegistered = true
}

export default defineRendererFeature({
  id: 'parties',
  routes: [
    {
      path: '/parties',
      access: 'session',
      load: () => import('./pages/PartiesPage')
    }
  ]
})
