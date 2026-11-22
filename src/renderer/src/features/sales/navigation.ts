// src\renderer\src\features\sales\navigation.ts
import { ShoppingBag } from 'lucide-react'
import { defineNavigationFeature } from '../../app/navigation/types'

export const SALES_UI_PERMISSIONS = {
  ORDERS_VIEW: 'sales.orders.view',
  ORDERS_MANAGE: 'sales.orders.manage',
  DELIVERIES_VIEW: 'sales.deliveries.view',
  DELIVERIES_MANAGE: 'sales.deliveries.manage',
  DELIVERIES_POST: 'sales.deliveries.post',
  INVOICES_VIEW: 'sales.invoices.view',
  INVOICES_MANAGE: 'sales.invoices.manage',
  INTEGRITY_VIEW: 'sales.integrity.view',
  INVENTORY_BALANCES_VIEW: 'inventory.balances.view',
  INVENTORY_RESERVATIONS_VIEW: 'inventory.reservations.view',
  INVENTORY_MOVEMENTS_VIEW: 'inventory.movements.view',
  INVENTORY_MOVEMENTS_POST: 'inventory.movements.post',
  PARTIES_VIEW: 'parties.view',
  PARTIES_SENSITIVE_VIEW: 'parties.sensitive.view'
} as const

export default defineNavigationFeature({
  id: 'sales', order: 55,
  label: { fa: 'مدیریت فروش', ps: 'د پلور مدیریت', en: 'Sales' },
  icon: ShoppingBag,
  items: [
    { id: 'sales-orders', path: '/sales/orders',
      label: { fa: 'سفارش‌های فروش', ps: 'د پلور امرونه', en: 'Sales orders' },
      permission: { code: SALES_UI_PERMISSIONS.ORDERS_VIEW, scope: 'BRANCH' } },
    { id: 'sales-deliveries', path: '/sales/deliveries',
      label: { fa: 'تحویل فروش', ps: 'د پلور سپارنې', en: 'Deliveries' },
      permission: { code: SALES_UI_PERMISSIONS.DELIVERIES_VIEW, scope: 'BRANCH' } },
    { id: 'sales-invoices', path: '/sales/invoices',
      label: { fa: 'فاکتورهای فروش', ps: 'د پلور بیلونه', en: 'Sales invoices' },
      permission: { code: SALES_UI_PERMISSIONS.INVOICES_VIEW, scope: 'BRANCH' } }
  ]
})
