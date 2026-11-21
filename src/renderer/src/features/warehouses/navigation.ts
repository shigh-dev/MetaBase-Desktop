import { Warehouse } from 'lucide-react'
import { defineNavigationFeature } from '../../app/navigation/types'

export const WAREHOUSE_UI_PERMISSIONS = {
  RPC_ACCESS: 'warehouses.rpc.access',
  VIEW: 'warehouses.view',
  MANAGE: 'warehouses.manage',
  STATUS_MANAGE: 'warehouses.status.manage',
  LOCATIONS_VIEW: 'warehouses.locations.view',
  LOCATIONS_MANAGE: 'warehouses.locations.manage',
  BINS_VIEW: 'warehouses.bins.view',
  BINS_MANAGE: 'warehouses.bins.manage',
  SENSITIVE_VIEW: 'warehouses.sensitive.view',
  SENSITIVE_MANAGE: 'warehouses.sensitive.manage'
} as const

export default defineNavigationFeature({
  id: 'warehouses',
  order: 48,
  label: {
    fa: 'گدام‌ها و ذخیره‌سازی',
    ps: 'ګودامونه او زېرمه کول',
    en: 'Warehouses & storage'
  },
  icon: Warehouse,
  items: [
    {
      id: 'warehouses-setup',
      path: '/warehouses',
      label: {
        fa: 'مدیریت گدام‌ها',
        ps: 'د ګودامونو مدیریت',
        en: 'Warehouse setup'
      },
      permission: { code: WAREHOUSE_UI_PERMISSIONS.VIEW, scope: 'BRANCH' }
    }
  ]
})
