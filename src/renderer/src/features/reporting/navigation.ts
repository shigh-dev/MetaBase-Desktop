// src\renderer\src\features\reporting\navigation.ts
import { ChartNoAxesCombined } from 'lucide-react'
import { defineNavigationFeature } from '../../app/navigation/types'

export default defineNavigationFeature({
  id: 'reporting', order: 80,
  label: { fa: 'داشبوردها و گزارش‌ها', ps: 'ډشبورډونه او راپورونه', en: 'Dashboards & Reports' },
  icon: ChartNoAxesCombined,
  items: [
    { id: 'reporting-workspace', path: '/reports',
      label: { fa: 'مرکز گزارش‌ها', ps: 'د راپورونو مرکز', en: 'Reports workspace' },
      permission: { code: 'reporting.rpc.access', scope: 'TENANT' } }
  ]
})
