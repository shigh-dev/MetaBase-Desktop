// src/renderer/src/features/settings/navigation.ts

import { Settings2 } from 'lucide-react'

import {
  defineNavigationFeature
} from '../../app/navigation/types'

export default defineNavigationFeature({
  id: 'settings',

  order: 90,

  label: {
    fa: 'تنظیمات',
    ps: 'تنظیمات',
    en: 'Settings'
  },

  icon: Settings2,

  items: [
    {
      id: 'settings-home',

      path: '/settings',

      label: {
        fa: 'تنظیمات',
        ps: 'تنظیمات',
        en: 'Settings'
      },

      permission: null
    }
  ]
})