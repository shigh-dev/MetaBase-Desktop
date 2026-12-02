// src/renderer/src/features/catalog/routes.tsx

import { useEffect } from 'react'
import { Navigate } from 'react-router'
import { toast } from 'sonner'

import {
  defineRendererFeature
} from '../../app/router'

import i18n, {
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

export function showBrandsUnavailableToast(): void {
  ensureCatalogTranslations()

  toast.info(i18n.t('brandsUnavailable', { ns: 'catalog' }), {
    id: 'catalog-brands-unavailable'
  })
}

function BrandsUnavailableRoute(): React.JSX.Element {
  useEffect(() => {
    showBrandsUnavailableToast()
  }, [])

  return <Navigate to="/catalog/categories" replace />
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
      load: async () => ({ default: BrandsUnavailableRoute })
    },
    {
      path: '/catalog/units',
      access: 'session',
      load: () => import('./CatalogPage')
    }
  ]
})