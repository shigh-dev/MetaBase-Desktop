import { PackageSearch } from 'lucide-react'
import { defineNavigationFeature } from '../../app/navigation/types'

/** Permission constants are UI hints; Backend checks the actual branch and license. */
export const INVENTORY_UI_PERMISSIONS = {
  VIEW: 'inventory.view',
  MOVEMENTS_VIEW: 'inventory.movements.view',
  BALANCES_VIEW: 'inventory.balances.view',
  TRACKING_VIEW: 'inventory.tracking.view',
  RESERVATIONS_VIEW: 'inventory.reservations.view',
  ADJUSTMENTS_VIEW: 'inventory.adjustments.view',
  COUNTS_VIEW: 'inventory.counts.view',
  COUNTS_MANAGE: 'inventory.counts.manage',
  TRANSFERS_VIEW: 'inventory.transfers.view',
  TRANSFERS_MANAGE: 'inventory.transfers.manage',
  APPROVAL_APPLY: 'inventory.approvals.apply',
  INTEGRITY_VIEW: 'inventory.integrity.view',
  WAREHOUSES_VIEW: 'warehouses.view'
} as const

export default defineNavigationFeature({
  id: 'inventory',
  order: 49,
  label: { fa: 'موجودی کالا', ps: 'د توکو زېرمه', en: 'Inventory' },
  icon: PackageSearch,
  items: [{
    id: 'inventory-operations',
    path: '/inventory',
    label: {
      fa: 'عملیات موجودی',
      ps: 'د زېرمو عملیات',
      en: 'Inventory operations'
    },
    permission: { code: INVENTORY_UI_PERMISSIONS.VIEW, scope: 'BRANCH' }
  }]
})
