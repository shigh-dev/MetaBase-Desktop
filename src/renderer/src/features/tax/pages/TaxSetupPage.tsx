// src/renderer/src/features/tax/pages/TaxSetupPage.tsx
import { useState } from 'react'
import { ReceiptText } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type {
  WorkspaceContextResult
} from '../../../../../shared/contracts/workspace'

import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import { hasNavigationPermission } from '../../../app/navigation/registry'
import { ensureTaxTranslations } from '../routes'
import { TAX_UI_PERMISSIONS } from '../navigation'

import TaxCategoryManager from '../components/TaxCategoryManager'
import TaxRuleManager from '../components/TaxRuleManager'
import TaxRateManager from '../components/TaxRateManager'
import TaxExemptionManager from '../components/TaxExemptionManager'
import TaxCalculationPreview from '../components/TaxCalculationPreview'

ensureTaxTranslations()

type TaxTab =
  | 'categories'
  | 'rules'
  | 'rates'
  | 'exemptions'
  | 'calculator'

interface TaxTabDefinition {
  readonly id: TaxTab
  readonly permission: string
}

const TABS: readonly TaxTabDefinition[] = [
  {
    id: 'categories',
    permission: TAX_UI_PERMISSIONS.CATEGORIES_VIEW
  },
  {
    id: 'rules',
    permission: TAX_UI_PERMISSIONS.RULES_VIEW
  },
  {
    id: 'rates',
    permission: TAX_UI_PERMISSIONS.RATES_VIEW
  },
  {
    id: 'exemptions',
    permission: TAX_UI_PERMISSIONS.EXEMPTIONS_VIEW
  },
  {
    id: 'calculator',
    permission: TAX_UI_PERMISSIONS.CALCULATE
  }
]

interface TaxSetupContentProps {
  readonly identityKey: string
  readonly workspace: WorkspaceContextResult
}

function TaxSetupContent({
  identityKey,
  workspace
}: TaxSetupContentProps): React.JSX.Element {
  const { t } = useTranslation('tax')

  const [requestedTab, setRequestedTab] =
    useState<TaxTab>('categories')

  function permitted(code: string): boolean {
    return hasNavigationPermission(workspace, {
      code,
      scope: 'TENANT'
    })
  }

  const availableTabs = TABS.filter(item =>
    permitted(item.permission)
  )

  const currentTab =
    availableTabs.some(item => item.id === requestedTab)
      ? requestedTab
      : availableTabs[0]?.id

  const canManageCategories =
    permitted(TAX_UI_PERMISSIONS.CATEGORIES_MANAGE)

  const canManageRules =
    permitted(TAX_UI_PERMISSIONS.RULES_MANAGE)

  const canManageRates =
    permitted(TAX_UI_PERMISSIONS.RATES_MANAGE)

  const canManageExemptions =
    permitted(TAX_UI_PERMISSIONS.EXEMPTIONS_MANAGE)

  return (
    <div className="space-y-3">
      <header className="flex items-start gap-3 border-b border-line pb-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-app-lg bg-brand-soft text-brand">
          <ReceiptText size={24} aria-hidden="true" />
        </div>

        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-content">
            {t('title')}
          </h1>

          <p className="mt-1 text-sm leading-6 text-content-secondary">
            {t('subtitle')}
          </p>
        </div>
      </header>

      {availableTabs.length > 0 && (
        <nav
          aria-label={t('title')}
          className="flex flex-wrap gap-1 rounded-app-md border border-line bg-surface p-1.5"
        >
          {availableTabs.map(({ id }) => (
            <button
              key={id}
              type="button"
              aria-current={currentTab === id ? 'page' : undefined}
              onClick={() => setRequestedTab(id)}
              className={`min-h-9 rounded-app-sm px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-brand ${
                currentTab === id
                  ? 'bg-brand text-white'
                  : 'text-content-secondary hover:bg-surface-secondary hover:text-content'
              }`}
            >
              {t(`sections.${id}`)}
            </button>
          ))}
        </nav>
      )}

      {!currentTab && (
        <section className="mb-panel rounded-app-md border border-line bg-surface p-4">
          <p role="alert" className="text-sm text-danger">
            {t('messages.noPermission')}
          </p>
        </section>
      )}

      {currentTab === 'categories' && (
        <TaxCategoryManager
          key={`${identityKey}:categories`}
          identityKey={identityKey}
          canManage={canManageCategories}
        />
      )}

      {currentTab === 'rules' && (
        <TaxRuleManager
          key={`${identityKey}:rules`}
          identityKey={identityKey}
          canManage={canManageRules}
          legalEntities={workspace.legalEntities}
        />
      )}

      {currentTab === 'rates' && (
        <TaxRateManager
          key={`${identityKey}:rates`}
          identityKey={identityKey}
          canManage={canManageRates}
        />
      )}

      {currentTab === 'exemptions' && (
        <TaxExemptionManager
          key={`${identityKey}:exemptions`}
          identityKey={identityKey}
          canManage={canManageExemptions}
          legalEntities={workspace.legalEntities}
        />
      )}

      {currentTab === 'calculator' && (
        <TaxCalculationPreview
          key={`${identityKey}:calculator`}
          identityKey={identityKey}
        />
      )}
    </div>
  )
}

export default function TaxSetupPage(): React.JSX.Element {
  return (
    <WorkspaceLayout
      requiredPermission={{
        code: TAX_UI_PERMISSIONS.VIEW,
        scope: 'TENANT'
      }}
    >
      {({ auth, workspace }) => {
        const identityKey =
          `${auth.identity.tenantId}:${auth.identity.userId}:${workspace.device.id}`

        return (
          <TaxSetupContent
            key={identityKey}
            identityKey={identityKey}
            workspace={workspace}
          />
        )
      }}
    </WorkspaceLayout>
  )
}