// src/renderer/src/features/catalog/navigation.ts

import {
  Boxes
} from 'lucide-react'

import {
  CATALOG_PERMISSIONS
} from '../../../../shared/contracts/catalog'

import {
  defineNavigationFeature
} from '../../app/navigation/types'

export default defineNavigationFeature({
  id: 'catalog',

  order: 20,

  label: {
    fa: 'مدیریت کالاها',
    ps: 'د توکو مدیریت',
    en: 'Catalog'
  },

  icon: Boxes,

  items: [
    {
      id: 'categories',

      path: '/catalog/categories',

      label: {
        fa: 'دسته‌بندی‌ها',
        ps: 'کټګورۍ',
        en: 'Categories'
      },

      permission: {
        code: CATALOG_PERMISSIONS.VIEW,
        scope: 'TENANT'
      }
    },
    {
      id: 'brands',

      path: '/catalog/brands',

      label: {
        fa: 'برندها',
        ps: 'برانډونه',
        en: 'Brands'
      },

      permission: {
        code: CATALOG_PERMISSIONS.VIEW,
        scope: 'TENANT'
      }
    },
    {
      id: 'units',

      path: '/catalog/units',

      label: {
        fa: 'واحدهای اندازه‌گیری',
        ps: 'د اندازه کولو واحدونه',
        en: 'Units of measure'
      },

      permission: {
        code: CATALOG_PERMISSIONS.VIEW,
        scope: 'TENANT'
      }
    }
  ]
})