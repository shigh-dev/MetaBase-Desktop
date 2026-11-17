// src/renderer/src/features/settings/routes.tsx

import { defineRendererFeature } from '../../app/router'

import {
  registerFeatureTranslations
} from '../../i18n'

import fa from '../../i18n/settings/fa'
import ps from '../../i18n/settings/ps'
import en from '../../i18n/settings/en'

let translationsRegistered = false

export function ensureSettingsTranslations(): void {
  if (translationsRegistered) {
    return
  }

  registerFeatureTranslations('settings', {
    fa,
    ps,
    en
  })

  translationsRegistered = true
}

export default defineRendererFeature({
  id: 'settings',

  routes: [
    {
      path: '/settings',
      access: 'session',
      load: () => import('./SettingsPage')
    }
  ]
})