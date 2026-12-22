import FactoryResetPanel from './components/FactoryResetPanel'
// src/renderer/src/features/settings/SettingsPage.tsx
import PasswordRecoveryPanel from '../password-recovery/PasswordRecoveryPanel'
import { ensureRecoveryTranslations } from '../password-recovery/translations'
import UpdatePanel from '@renderer/features/update/components/UpdatePanel'

import {
  useEffect,
  useState
} from 'react'
import {
  AlertCircle,
  RefreshCw,
  Settings2
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  hasNavigationPermission
} from '../../app/navigation/registry'

import type {
  WorkspaceContextResult
} from '../../../../shared/contracts/workspace'

import WorkspaceLayout from '../workspace/WorkspaceLayout'
import { useSettings } from './SettingsProvider'

import CompanySettingsForm from './components/CompanySettingsForm'
import PersonalPreferencesForm from './components/PersonalPreferencesForm'

import {
  ensureSettingsTranslations
} from './routes'

interface SettingsContentProps {
  workspace: WorkspaceContextResult
}

function SettingsContent({
  workspace
}: SettingsContentProps): React.JSX.Element {
  const { t } = useTranslation('settings')

  const {
    state,
    snapshot,
    reload
  } = useSettings()

  const canManageOrganization =
    hasNavigationPermission(workspace, {
      code: 'organization.manage',
      scope: 'TENANT'
    })

  const canManageSettings =
    hasNavigationPermission(workspace, {
      code: 'settings.manage',
      scope: 'TENANT'
    })

  if (state === 'loading') {
    return (
      <div
        role="status"
        className="rounded-app-lg border border-line bg-surface p-5 text-center text-sm text-content-secondary"
      >
        {t('loading')}
      </div>
    )
  }

  if (state === 'error' || !snapshot) {
    return (
      <section
        role="alert"
        className="mb-panel rounded-app-lg border border-line bg-surface p-5 text-center"
      >
        <AlertCircle
          size={28}
          className="mx-auto text-danger"
          aria-hidden="true"
        />

        <p className="mt-3 text-sm text-content-secondary">
          {t('loadError')}
        </p>

        <button
          type="button"
          onClick={() => void reload()}
          className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-app-md border border-line px-4 text-sm font-semibold text-content hover:bg-surface-secondary"
        >
          <RefreshCw size={16} aria-hidden="true" />
          {t('retry')}
        </button>
      </section>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-app-md bg-brand-soft text-brand">
            <Settings2
              size={23}
              aria-hidden="true"
            />
          </div>

          <div>
            <h1 className="tracking-tight text-xl font-semibold text-content">
              {t('title')}
            </h1>

            <p className="mt-1 text-xs text-content-secondary">
              {t('subtitle')}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void reload()}
          className="inline-flex min-h-10 items-center gap-2 rounded-app-md border border-line px-4 text-xs font-medium text-content-secondary hover:bg-surface-secondary"
        >
          <RefreshCw size={15} aria-hidden="true" />
          {t('refresh')}
        </button>
      </div>

      {workspace.roles.some(r=>r.code==="OWNER"&&r.scope==="TENANT")&&<><UpdatePanel/><PasswordRecoveryPanel/></>}
      <PersonalPreferencesForm
        preferences={snapshot.preferences}
      />

      <CompanySettingsForm
        snapshot={snapshot}
        canManageOrganization={canManageOrganization}
        canManageSettings={canManageSettings}
      />
      {workspace.roles.some(r=>r.code==="OWNER"&&r.scope==="TENANT")&&<FactoryResetPanel/>}
    </div>
  )
}

export default function SettingsPage(): React.JSX.Element | null {
  const [translationsReady, setTranslationsReady] =
    useState(false)

  useEffect(() => {
    ensureSettingsTranslations()
    ensureRecoveryTranslations()
    setTranslationsReady(true)
  }, [])

  if (!translationsReady) {
    return null
  }

  return (
    <WorkspaceLayout>
      {({ workspace }) => (
        <SettingsContent workspace={workspace} />
      )}
    </WorkspaceLayout>
  )
}
