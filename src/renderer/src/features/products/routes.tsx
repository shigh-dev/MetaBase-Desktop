// src/renderer/src/features/products/routes.tsx

import {
  defineRendererFeature
} from '../../app/router'

import {
  registerFeatureTranslations
} from '../../i18n'

import fa from '../../i18n/products/fa'
import ps from '../../i18n/products/ps'
import en from '../../i18n/products/en'

function withSearchLabels<T extends {
  fields: {
    name: string
    code: string
  }

  filters: {
    searchPlaceholder: string
  }
}>(dictionary: T): T {
  return {
    ...dictionary,

    filters: {
      ...dictionary.filters,

      searchPlaceholder:
        `${dictionary.fields.name} / ${dictionary.fields.code}`
    }
  }
}

let translationsRegistered = false

export function ensureProductsTranslations(): void {
  if (translationsRegistered) {
    return
  }

  registerFeatureTranslations('products', {
    fa: withSearchLabels(fa),
    ps: withSearchLabels(ps),
    en: withSearchLabels(en)
  })

  translationsRegistered = true
}

export default defineRendererFeature({
  id: 'products',

  routes: [
    {
      path: '/products',
      access: 'session',
      load: () => import('./ProductsPage')
    },

    {
      path: '/products/new',
      access: 'session',
      load: () => import('./ProductEditorPage')
    },

    {
      path: '/products/:productId/edit',
      access: 'session',
      load: () => import('./ProductEditorPage')
    },

    {
      path: '/products/:productId',
      access: 'session',
      load: () => import('./ProductEditorPage')
    }
  ]
})