// src/renderer/src/features/workspace/dashboard/lib/dashboard-translations.ts

import { registerFeatureTranslations } from '../../../../i18n'
import type { FeatureTranslations } from '../../../../i18n'
import en from '../../../../i18n/dashboard/en'
import fa from '../../../../i18n/dashboard/fa'
import ps from '../../../../i18n/dashboard/ps'

export const DASHBOARD_NAMESPACE = 'dashboard'

const translations = { en, fa, ps } satisfies FeatureTranslations

let registered = false

export function ensureDashboardTranslations(): void {
  if (registered) return

  registerFeatureTranslations(DASHBOARD_NAMESPACE, translations)
  registered = true
}
