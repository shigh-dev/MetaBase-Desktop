// src\renderer\src\features\purchasing\navigation.ts
import { ShoppingCart } from 'lucide-react'
import { defineNavigationFeature } from '../../app/navigation/types'

export const PURCHASING_UI_PERMISSIONS = {
  ORDERS_VIEW: 'purchasing.orders.view',
  ORDERS_MANAGE: 'purchasing.orders.manage',
  ORDERS_APPROVE: 'purchasing.orders.approve',
  RECEIPTS_VIEW: 'purchasing.receipts.view',
  RECEIPTS_MANAGE: 'purchasing.receipts.manage',
  RECEIPTS_POST: 'purchasing.receipts.post',
  INVOICES_VIEW: 'purchasing.invoices.view',
  INVOICES_MANAGE: 'purchasing.invoices.manage',
  INTEGRITY_VIEW: 'purchasing.integrity.view',
  INVENTORY_MOVEMENTS_POST: 'inventory.movements.post'
} as const

export default defineNavigationFeature({
  id: 'purchasing',
  order: 50,
  label: { fa: 'مدیریت خرید', ps: 'د پېرودلو مدیریت', en: 'Purchasing' },
  icon: ShoppingCart,
  items: [
    { id: 'purchasing-orders', path: '/purchasing/orders',
      label: { fa: 'سفارش‌های خرید', ps: 'د پېرود امرونه', en: 'Purchase orders' },
      permission: { code: PURCHASING_UI_PERMISSIONS.ORDERS_VIEW, scope: 'BRANCH' } },
    { id: 'purchasing-receipts', path: '/purchasing/receipts',
      label: { fa: 'دریافت کالا', ps: 'د توکو ترلاسه کول', en: 'Goods receipts' },
      permission: { code: PURCHASING_UI_PERMISSIONS.RECEIPTS_VIEW, scope: 'BRANCH' } },
    { id: 'purchasing-invoices', path: '/purchasing/invoices',
      label: { fa: 'فاکتورهای خرید', ps: 'د پېرود بیلونه', en: 'Purchase invoices' },
      permission: { code: PURCHASING_UI_PERMISSIONS.INVOICES_VIEW, scope: 'BRANCH' } }
  ]
})
