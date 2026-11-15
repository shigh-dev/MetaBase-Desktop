// src/renderer/src/features/auth/routes.tsx

import { defineRendererFeature } from '../../app/router'
import {
  registerFeatureTranslations
} from '../../i18n'
import type { TranslationDictionary } from '../../i18n'

const dictionaries = import.meta.glob<TranslationDictionary>(
  '../../i18n/auth/{fa,ps,en}.ts',
  {
    eager: true,
    import: 'default'
  }
)

let translationsRegistered = false

export function ensureAuthTranslations(): void {
  if (translationsRegistered) return

  const fa = dictionaries['../../i18n/auth/fa.ts']
  const ps = dictionaries['../../i18n/auth/ps.ts']
  const en = dictionaries['../../i18n/auth/en.ts']

  if (!fa || !ps || !en) return

  registerFeatureTranslations('auth', { fa, ps, en })
  translationsRegistered = true
}

export default defineRendererFeature({
  id: 'auth',

  routes: [
    {
      path: '/login',
      access: 'public',
      load: () => import('./LoginPage')
    },
    {
      path: '/lock',
      access: 'public',
      load: () => import('./LockPage')
    }
  ]
})