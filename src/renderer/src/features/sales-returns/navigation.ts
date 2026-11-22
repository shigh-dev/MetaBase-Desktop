// src\renderer\src\features\sales-returns\navigation.ts
import { RotateCcw } from 'lucide-react'
import { defineNavigationFeature } from '../../app/navigation/types'
export const SALES_RETURN_UI_PERMISSIONS = {
  VIEW: 'sales-returns.drafts.view', MANAGE: 'sales-returns.drafts.manage',
  STOCK: 'sales-returns.stock.post', REFUND: 'sales-returns.refunds.view',
  SALES_INVOICE_VIEW: 'sales.invoices.view', PARTIES_VIEW: 'parties.view',
  PARTIES_SENSITIVE: 'parties.sensitive.view', INVENTORY_MOVEMENTS_VIEW: 'inventory.movements.view'
} as const
export default defineNavigationFeature({
  id: 'sales-returns', order: 59,
  label: { fa: 'برگشت فروش', ps: 'د پلور بېرته ستنول', en: 'Sales returns' },
  icon: RotateCcw,
  items: [{ id: 'sales-returns-workspace', path: '/sales-returns',
    label: { fa: 'برگشت از فاکتور', ps: 'له بیل څخه بېرته ستنول', en: 'Invoice returns' },
    permission: { code: SALES_RETURN_UI_PERMISSIONS.VIEW, scope: 'BRANCH' } }]
})
