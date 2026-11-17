// src/renderer/src/features/workspace/navigation.ts

import { LayoutDashboard } from 'lucide-react'

import {
  defineNavigationFeature
} from '../../app/navigation/types'

export default defineNavigationFeature({
  id: 'workspace',

  order: 0,

  label: {
    fa: 'داشبورد',
    ps: 'ډشبورډ',
    en: 'Dashboard'
  },

  icon: LayoutDashboard,

  items: [
    {
      id: 'overview',

      path: '/workspace',

      label: {
        fa: 'نمای کلی',
        ps: 'عمومي کتنه',
        en: 'Overview'
      },

      permission: null
    }
  ]
})