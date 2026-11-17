// src/renderer/src/features/catalog/routes.tsx

import {
  defineRendererFeature
} from '../../app/router'

import {
  registerFeatureTranslations
} from '../../i18n'

import fa from '../../i18n/catalog/fa'
import ps from '../../i18n/catalog/ps'
import en from '../../i18n/catalog/en'

let translationsRegistered = false

export function ensureCatalogTranslations(): void {
  if (translationsRegistered) {
    return
  }

  registerFeatureTranslations('catalog', {
    fa,
    ps,
    en
  })

  translationsRegistered = true
}

export default defineRendererFeature({
  id: 'catalog',

  routes: [
    {
      path: '/catalog',
      access: 'session',
      load: () => import('./CatalogPage')
    },
    {
      path: '/catalog/categories',
      access: 'session',
      load: () => import('./CatalogPage')
    },
    {
      path: '/catalog/brands',
      access: 'session',
      load: () => import('./CatalogPage')
    },
    {
      path: '/catalog/units',
      access: 'session',
      load: () => import('./CatalogPage')
    }
  ]
})