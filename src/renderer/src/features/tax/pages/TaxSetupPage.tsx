
import { useEffect, useState } from 'react'
import { ReceiptText } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { WorkspaceContextResult } from '../../../../../shared/contracts/workspace'
import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import { hasNavigationPermission } from '../../../app/navigation/registry'
import { ensureTaxTranslations } from '../routes'
import { TAX_UI_PERMISSIONS } from '../navigation'
import TaxCategoryManager from '../components/TaxCategoryManager'
import TaxRuleManager from '../components/TaxRuleManager'
import TaxRateManager from '../components/TaxRateManager'
import TaxExemptionManager from '../components/TaxExemptionManager'
import TaxCalculationPreview from '../components/TaxCalculationPreview'

type TaxTab = 'categories' | 'rules' | 'rates' | 'exemptions' | 'calculator'

type TaxTabDefinition = {
  readonly id: TaxTab
  readonly permission: string
}

const TABS: readonly TaxTabDefinition[] = [
  { id: 'categories', permission: TAX_UI_PERMISSIONS.CATEGORIES_VIEW },
  { id: 'rules', permission: TAX_UI_PERMISSIONS.RULES_VIEW },
  { id: 'rates', permission: TAX_UI_PERMISSIONS.RATES_VIEW },
  { id: 'exemptions', permission: TAX_UI_PERMISSIONS.EXEMPTIONS_VIEW },
  { id: 'calculator', permission: TAX_UI_PERMISSIONS.CALCULATE }
]

interface TaxSetupContentProps {
  readonly identityKey: string
  readonly workspace: WorkspaceContextResult
}

function TaxSetupContent({ identityKey, workspace }: TaxSetupContentProps): React.JSX.Element {
  const { t } = useTranslation('tax')
  const [requestedTab, setRequestedTab] = useState<TaxTab>('categories')

  const permitted = (code: string): boolean =>
    hasNavigationPermission(workspace, { code, scope: 'TENANT' })

  const availableTabs = TABS.filter((item) => permitted(item.permission))
  const currentTab = availableTabs.some((item) => item.id === requestedTab)
    ? requestedTab
    : availableTabs[0]?.id

  const canManageCategories = permitted(TAX_UI_PERMISSIONS.CATEGORIES_MANAGE)
  const canManageRules = permitted(TAX_UI_PERMISSIONS.RULES_MANAGE)
  const canManageRates = permitted(TAX_UI_PERMISSIONS.RATES_MANAGE)
  const canManageExemptions = permitted(TAX_UI_PERMISSIONS.EXEMPTIONS_MANAGE)

  return (
    <div className="space-y-6">
      <header className="flex items-start gap-3">
        <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
          <ReceiptText size={22} />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-content">{t('title')}</h1>
          <p className="mt-1 text-sm text-content-secondary">{t('subtitle')}</p>
        </div>
      </header>

      {availableTabs.length > 0 && (
        <nav aria-label={t('title')} className="flex flex-wrap gap-2 border-b border-line pb-3">
          {availableTabs.map(({ id }) => (
            <button
              key={id}
              type="button"
              aria-current={currentTab === id ? 'page' : undefined}
              onClick={() => setRequestedTab(id)}
              className={
                `rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                  currentTab === id
                    ? 'bg-brand text-white'
                    : 'border border-line bg-surface text-content hover:bg-surface-secondary'
                }`
              }
            >
              {t(`sections.${id}`)}
            </button>
          ))}
        </nav>
      )}

      {!currentTab && (
        <p role="alert" className="text-sm text-danger">
          {t('messages.noPermission')}
        </p>
      )}

      {currentTab === 'categories' && (
        <TaxCategoryManager identityKey={identityKey} canManage={canManageCategories} />
      )}

      {currentTab === 'rules' && (
        <TaxRuleManager identityKey={identityKey} canManage={canManageRules} />
      )}

      {currentTab === 'rates' && (
        <TaxRateManager identityKey={identityKey} canManage={canManageRates} />
      )}

      {currentTab === 'exemptions' && (
        <TaxExemptionManager identityKey={identityKey} canManage={canManageExemptions} />
      )}

      {currentTab === 'calculator' && (
        <TaxCalculationPreview identityKey={identityKey} />
      )}
    </div>
  )
}

export default function TaxSetupPage(): React.JSX.Element | null {
  const [translationsReady, setTranslationsReady] = useState(false)

  useEffect(() => {
    ensureTaxTranslations()
    setTranslationsReady(true)
  }, [])

  if (!translationsReady) {
    return null
  }

  return (
    <WorkspaceLayout requiredPermission={{ code: TAX_UI_PERMISSIONS.VIEW, scope: 'TENANT' }}>
      {({ auth, workspace }) => {
        const identityKey = `${auth.identity.tenantId}:${auth.identity.userId}`

        return (
          <TaxSetupContent
            identityKey={identityKey}
            workspace={workspace}
          />
        )
      }}
    </WorkspaceLayout>
  )
}
