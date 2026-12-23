import { ContactRound } from 'lucide-react'
import { defineNavigationFeature } from '../../app/navigation/types'

export const PARTIES_UI_PERMISSIONS = {
  VIEW: 'parties.view',
  MANAGE: 'parties.manage',
  STATUS_MANAGE: 'parties.status.manage',
  SENSITIVE_VIEW: 'parties.sensitive.view',
  SENSITIVE_MANAGE: 'parties.sensitive.manage'
} as const

export default defineNavigationFeature({
  id: 'parties',
  order: 35,
  label: {
    fa: 'اشخاص و طرف‌های تجاری',
    ps: 'اشخاص او سوداګریز لوري',
    en: 'Parties'
  },
  icon: ContactRound,
  items: [
    {
      id: 'parties-list',
      path: '/parties',
      label: {
        fa: 'مشتریان و فروشندگان',
        ps: 'پېرودونکي او پلورونکي',
        en: 'Customers & suppliers'
      },
      permission: { code: PARTIES_UI_PERMISSIONS.VIEW, scope: 'TENANT' }
    }
  ]
})
