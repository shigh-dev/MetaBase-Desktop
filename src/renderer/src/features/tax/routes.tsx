// src/renderer/src/features/tax/routes.tsx
import { useEffect } from 'react'
import { Navigate } from 'react-router'
import { toast } from 'sonner'

import { defineRendererFeature } from '../../app/router'
import i18n, { registerFeatureTranslations } from '../../i18n'
import fa from '../../i18n/tax/fa'
import ps from '../../i18n/tax/ps'
import en from '../../i18n/tax/en'

export const TAX_UI_ENABLED: boolean = false

let registered = false
export function ensureTaxTranslations(): void {
  if (registered) return
  registerFeatureTranslations('tax', { fa, ps, en })
  registered = true
}

export function showTaxUnavailableToast(): void {
  ensureTaxTranslations()

  toast.info(i18n.t('messages.marketUnavailable', { ns: 'tax' }), {
    id: 'tax-market-unavailable'
  })
}

function TaxUnavailableRoute(): React.JSX.Element {
  useEffect(() => {
    showTaxUnavailableToast()
  }, [])

  return <Navigate to="/workspace" replace />
}

export default defineRendererFeature({
  id: 'tax',
  routes: [
    {
      path: '/tax/setup',
      access: 'session',
      load: TAX_UI_ENABLED
        ? () => import('./pages/TaxSetupPage')
        : async () => ({ default: TaxUnavailableRoute })
    }
  ]
})
