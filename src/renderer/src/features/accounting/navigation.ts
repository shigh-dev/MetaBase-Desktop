// src\renderer\src\features\accounting\navigation.ts
import { BookOpenText } from 'lucide-react'
import { defineNavigationFeature } from '../../app/navigation/types'

export default defineNavigationFeature({
  id: 'accounting',
  order: 70,
  label: { fa: 'حسابداری و دفترکل', ps: 'محاسبه او عمومي دفتر', en: 'Accounting & General Ledger' },
  icon: BookOpenText,
  items: [
    { id: 'accounting-workspace', path: '/accounting',
      label: { fa: 'مدیریت حسابداری', ps: 'د حسابدارۍ مدیریت', en: 'Accounting workspace' },
      permission: { code: 'accounting.accounts.view', scope: 'LEGAL_ENTITY' } }
  ]
})
