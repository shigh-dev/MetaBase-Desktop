// src/renderer/src/features/purchase-returns/navigation.ts
import { PackageMinus } from 'lucide-react'
import { defineNavigationFeature } from '../../app/navigation/types'

export const PURCHASE_RETURN_UI_PERMISSIONS = {
  VIEW: 'purchase-returns.returns.view',
  MANAGE: 'purchase-returns.returns.manage',
  APPROVE: 'purchase-returns.returns.approve',
  POST: 'purchase-returns.returns.post',
  INTEGRITY_VIEW: 'purchase-returns.integrity.view',
  INVENTORY_BALANCES_VIEW: 'inventory.balances.view',
  INVENTORY_MOVEMENTS_POST: 'inventory.movements.post'
} as const

export default defineNavigationFeature({
  id: 'purchase-returns',
  order: 55,
  label: { fa: 'برگشت خرید', ps: 'د پېرود بېرته ستنول', en: 'Purchase returns' },
  icon: PackageMinus,
  items: [
    {
      id: 'purchase-returns-list', path: '/purchase-returns',
      label: { fa: 'برگشت به فروشنده', ps: 'پلورونکي ته بېرته ستنول', en: 'Return to supplier' },
      permission: { code: PURCHASE_RETURN_UI_PERMISSIONS.VIEW, scope: 'BRANCH' }
    }
  ]
})
