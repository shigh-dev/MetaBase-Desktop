// src\renderer\src\features\payments\navigation.ts
import { Wallet } from 'lucide-react'
import { defineNavigationFeature } from '../../app/navigation/types'

export const PAYMENTS_UI_PERMISSIONS = {
  METHODS_VIEW: 'payments.methods.view',
  BANK_VIEW: 'payments.bank.view',
  RECEIPTS_VIEW: 'payments.receipts.view',
  DISBURSEMENTS_VIEW: 'payments.disbursements.view',
  RECONCILIATION_VIEW: 'payments.reconciliation.view',
  INTEGRITY_VIEW: 'payments.integrity.view'
} as const

export default defineNavigationFeature({
  id: 'payments',
  order: 60,
  label: { fa: 'قرض‌ها و صندوق', ps: 'تادیات او نغدې پیسې', en: 'Debts and cash' },
  icon: Wallet,
  items: [
    {
      id: 'payments-workspace',
      path: '/payments',
      label: { fa: 'مدیریت قرض‌ها', ps: 'د تادیاتو مدیریت', en: 'Customer debts' },
      permission: { code: PAYMENTS_UI_PERMISSIONS.RECEIPTS_VIEW, scope: 'BRANCH' }
    }
  ]
})
