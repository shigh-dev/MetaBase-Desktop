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
      permission: {
        code: 'accounting.accounts.view', scope: 'LEGAL_ENTITY',
        anyOf: [
          { code: 'accounting.accounts.manage', scope: 'LEGAL_ENTITY' },
          { code: 'accounting.periods.view', scope: 'LEGAL_ENTITY' },
          { code: 'accounting.periods.manage', scope: 'LEGAL_ENTITY' },
          { code: 'accounting.journals.view', scope: 'LEGAL_ENTITY' },
          { code: 'accounting.journals.manage', scope: 'LEGAL_ENTITY' },
          { code: 'accounting.integrity.view', scope: 'LEGAL_ENTITY' },
          { code: 'accounting.posting.manage', scope: 'LEGAL_ENTITY' }
        ]
      } }
  ]
})
