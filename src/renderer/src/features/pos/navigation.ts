// src\renderer\src\features\pos\navigation.ts
import { Monitor } from 'lucide-react'
import { defineNavigationFeature } from '../../app/navigation/types'
export const POS_UI_PERMISSIONS = {
  TERMINALS_VIEW: 'pos.terminals.view', TERMINALS_MANAGE: 'pos.terminals.manage',
  TERMINALS_STATUS: 'pos.terminals.status', SESSIONS_VIEW: 'pos.sessions.view',
  SESSIONS_OPEN: 'pos.sessions.open', SESSIONS_MANAGE: 'pos.sessions.manage',
  CASH_VIEW: 'pos.cash.view', CASH_MANAGE: 'pos.cash.manage',
  CASH_CLOSE: 'pos.cash.close', SALES_VIEW: 'pos.sales.view',
  SALES_MANAGE: 'pos.sales.manage'
} as const
export default defineNavigationFeature({
  id: 'pos', order: 58,
  label: { fa: 'صندوق فروشگاهی', ps: 'د پلور صندوق', en: 'Point of sale' },
  icon: Monitor,
  items: [{ id: 'pos-workspace', path: '/pos',
    label: { fa: 'ترمینال‌ها و شیفت‌ها', ps: 'ترمینلونه او شفټونه', en: 'Terminals and shifts' },
    permission: { code: POS_UI_PERMISSIONS.TERMINALS_VIEW, scope: 'BRANCH' } }]
})
