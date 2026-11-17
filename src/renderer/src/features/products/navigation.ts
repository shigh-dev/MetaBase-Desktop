// src/renderer/src/features/products/navigation.ts

import {
  Package
} from 'lucide-react'

import {
  defineNavigationFeature
} from '../../app/navigation/types'

export const PRODUCT_UI_PERMISSIONS = {
  VIEW: 'catalog.products.view',
  MANAGE: 'catalog.products.manage',

  VARIANTS_MANAGE: 'catalog.variants.manage',
  BARCODES_MANAGE: 'catalog.barcodes.manage',
  ATTRIBUTES_MANAGE: 'catalog.attributes.manage',

  UNITS_MANAGE: 'catalog.product-units.manage',
  MEDIA_MANAGE: 'catalog.product-media.manage'
} as const

export default defineNavigationFeature({
  id: 'products',

  order: 30,

  label: {
    fa: 'مدیریت محصولات',
    ps: 'د محصولاتو مدیریت',
    en: 'Product Management'
  },

  icon: Package,

  items: [
    {
      id: 'products-list',

      path: '/products',

      label: {
        fa: 'محصولات',
        ps: 'محصولات',
        en: 'Products'
      },

      permission: {
        code: PRODUCT_UI_PERMISSIONS.VIEW,
        scope: 'TENANT'
      }
    }
  ]
})