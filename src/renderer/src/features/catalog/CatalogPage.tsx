// src/renderer/src/features/catalog/CatalogPage.tsx

import {
  useEffect,
  useState
} from 'react'

import {
  NavLink,
  useLocation
} from 'react-router'

import {
  Boxes,
  FolderTree,
  Ruler,
  Tags
} from 'lucide-react'

import {
  useTranslation
} from 'react-i18next'

import {
  CATALOG_PERMISSIONS
} from '../../../../shared/contracts/catalog'

import type {
  AuthLoginResult
} from '../../../../shared/contracts/auth'

import type {
  WorkspaceContextResult
} from '../../../../shared/contracts/workspace'

import {
  hasNavigationPermission
} from '../../app/navigation/registry'

import WorkspaceLayout from '../workspace/WorkspaceLayout'

import {
  useSettings
} from '../settings/SettingsProvider'

import CategoryManager from './components/CategoryManager'
import CategoryErrorBoundary from './components/CategoryErrorBoundary'
import BrandManager from './components/BrandManager'
import UnitManager from './components/UnitManager'

import {
  ensureCatalogTranslations
} from './routes'

interface CatalogContentProps {
  auth: AuthLoginResult
  workspace: WorkspaceContextResult
}

type CatalogSection =
  | 'categories'
  | 'brands'
  | 'units'

function getSection(
  pathname: string
): CatalogSection {
  if (pathname === '/catalog/brands') {
    return 'brands'
  }

  if (pathname === '/catalog/units') {
    return 'units'
  }

  return 'categories'
}

function CatalogContent({
  auth,
  workspace
}: CatalogContentProps): React.JSX.Element {
  const { t } = useTranslation('catalog')
  const location = useLocation()

  const { snapshot } = useSettings()

  const section = getSection(
    location.pathname
  )

  const identityKey =
    `${auth.identity.tenantId}:${auth.identity.userId}`

  const pageSize =
    snapshot?.preferences.defaultPageSize ?? 25

  const canManageCategories =
    hasNavigationPermission(
      workspace,
      {
        code: CATALOG_PERMISSIONS.CATEGORIES_MANAGE,
        scope: 'TENANT'
      }
    )

  const canManageBrands =
    hasNavigationPermission(
      workspace,
      {
        code: CATALOG_PERMISSIONS.BRANDS_MANAGE,
        scope: 'TENANT'
      }
    )

  const canManageUnits =
    hasNavigationPermission(
      workspace,
      {
        code: CATALOG_PERMISSIONS.UNITS_MANAGE,
        scope: 'TENANT'
      }
    )

  const sections = [
    {
      id: 'categories',
      path: '/catalog/categories',
      label: t('categories'),
      icon: FolderTree
    },
    {
      id: 'brands',
      path: '/catalog/brands',
      label: t('brands'),
      icon: Tags
    },
    {
      id: 'units',
      path: '/catalog/units',
      label: t('units'),
      icon: Ruler
    }
  ] as const

  return (
    <div className="space-y-4">
      <header className="flex items-center gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-app-md bg-brand-soft text-brand">
          <Boxes
            size={24}
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-content">
            {t('title')}
          </h1>

          <p className="mt-1 text-xs leading-5 text-content-secondary">
            {t('subtitle')}
          </p>
        </div>
      </header>

      <nav
        aria-label={t('foundations')}
        className="flex flex-wrap gap-1 rounded-app-lg border border-line bg-surface p-1.5"
      >
        {sections.map((item) => {
          const Icon = item.icon
          const active = section === item.id

          return (
            <NavLink
              key={item.id}
              to={item.path}
              aria-current={
                active ? 'page' : undefined
              }
              className={`inline-flex min-h-10 items-center gap-2 rounded-app-md px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand ${
                active
                  ? 'bg-brand-soft text-brand'
                  : 'text-content-secondary hover:bg-surface-secondary'
              }`}
            >
              <Icon
                size={17}
                aria-hidden="true"
              />

              {item.label}
            </NavLink>
          )
        })}
      </nav>

      {section === 'categories' && (
        <CategoryErrorBoundary key={`${identityKey}:categories`}>
          <CategoryManager
            identityKey={identityKey}
            pageSize={pageSize}
            canManage={canManageCategories}
          />
        </CategoryErrorBoundary>
      )}

      {section === 'brands' && (
        <BrandManager
          key={`${identityKey}:brands`}
          identityKey={identityKey}
          pageSize={pageSize}
          canManage={canManageBrands}
        />
      )}

      {section === 'units' && (
        <UnitManager
          key={`${identityKey}:units`}
          identityKey={identityKey}
          pageSize={pageSize}
          canManage={canManageUnits}
        />
      )}
    </div>
  )
}

export default function CatalogPage(): React.JSX.Element | null {
  const [translationsReady, setTranslationsReady] =
    useState(false)

  useEffect(() => {
    ensureCatalogTranslations()
    setTranslationsReady(true)
  }, [])

  if (!translationsReady) {
    return null
  }

  return (
    <WorkspaceLayout
      requiredPermission={{
        code: CATALOG_PERMISSIONS.VIEW,
        scope: 'TENANT'
      }}
    >
      {({ auth, workspace }) => (
        <CatalogContent
          auth={auth}
          workspace={workspace}
        />
      )}
    </WorkspaceLayout>
  )
}
