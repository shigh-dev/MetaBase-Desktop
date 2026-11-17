// src/renderer/src/features/products/ProductsPage.tsx

import {
  useEffect,
  useState
} from 'react'

import {
  useNavigate
} from 'react-router'

import {
  Package,
  Plus,
  RefreshCw,
  Search
} from 'lucide-react'

import {
  useTranslation
} from 'react-i18next'

import type {
  AuthLoginResult
} from '../../../../shared/contracts/auth'

import type {
  WorkspaceContextResult
} from '../../../../shared/contracts/workspace'

import type {
  CatalogCategory,
  CatalogBrand
} from '../../../../shared/contracts/catalog'

import type {
  ProductKind,
  ProductStatus
} from '../../../../shared/contracts/products'

import {
  PRODUCT_KINDS,
  PRODUCT_STATUSES
} from '../../../../shared/contracts/products'

import {
  hasNavigationPermission
} from '../../app/navigation/registry'

import {
  useSettings
} from '../settings/SettingsProvider'

import WorkspaceLayout from '../workspace/WorkspaceLayout'

import {
  catalogApi
} from '../catalog/hooks/useCatalog'

import {
  DEFAULT_PRODUCT_PAGE_SIZE,
  useProductsList
} from './hooks/useProducts'

import ProductTable from './components/ProductTable'

import {
  PRODUCT_UI_PERMISSIONS
} from './navigation'

import {
  ensureProductsTranslations
} from './routes'

interface ProductsContentProps {
  auth: AuthLoginResult
  workspace: WorkspaceContextResult
}

const fieldClass =
  'min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand'

async function loadCategories(): Promise<CatalogCategory[]> {
  const collected: CatalogCategory[] = []
  let page = 1

  while (true) {
    const result = await catalogApi.categories.list({
      page,
      pageSize: 100,
      status: 'ACTIVE',
      search: ''
    })

    collected.push(...result.items)

    if (
      collected.length >= result.total ||
      result.items.length === 0
    ) {
      break
    }

    page += 1
  }

  return collected
}

async function loadBrands(): Promise<CatalogBrand[]> {
  const collected: CatalogBrand[] = []
  let page = 1

  while (true) {
    const result = await catalogApi.brands.list({
      page,
      pageSize: 100,
      status: 'ACTIVE',
      search: ''
    })

    collected.push(...result.items)

    if (
      collected.length >= result.total ||
      result.items.length === 0
    ) {
      break
    }

    page += 1
  }

  return collected
}

function ProductsContent({
  auth,
  workspace
}: ProductsContentProps): React.JSX.Element {
  const { t } = useTranslation('products')
  const navigate = useNavigate()

  const { snapshot } = useSettings()

  const identityKey =
    `${auth.identity.tenantId}:${auth.identity.userId}`

  const canManage = hasNavigationPermission(
    workspace,
    {
      code: PRODUCT_UI_PERMISSIONS.MANAGE,
      scope: 'TENANT'
    }
  )

  const configuredPageSize =
    snapshot?.preferences.defaultPageSize ??
    DEFAULT_PRODUCT_PAGE_SIZE

  const pageSize = Math.max(
    1,
    Math.min(
      100,
      Math.trunc(configuredPageSize)
    )
  )

  const list = useProductsList(
    identityKey,
    {
      page: 1,
      pageSize,
      search: '',
      status: 'ALL',
      kind: 'ALL'
    }
  )

  const [searchText, setSearchText] = useState('')

  const [categories, setCategories] =
    useState<CatalogCategory[]>([])

  const [brands, setBrands] =
    useState<CatalogBrand[]>([])

  const [referencesLoading, setReferencesLoading] =
    useState(true)

  const [referencesError, setReferencesError] =
    useState(false)

  const [referencesRevision, setReferencesRevision] =
    useState(0)

  useEffect(() => {
    list.setQuery((current) => {
      if (current.pageSize === pageSize) {
        return current
      }

      return {
        ...current,
        page: 1,
        pageSize
      }
    })
  }, [pageSize, list.setQuery])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const normalized = searchText.trim()

      list.setQuery((current) => {
        if ((current.search ?? '') === normalized) {
          return current
        }

        return {
          ...current,
          page: 1,
          search: normalized
        }
      })
    }, 300)

    return () => {
      window.clearTimeout(timer)
    }
  }, [
    searchText,
    list.setQuery
  ])

  useEffect(() => {
    let cancelled = false

    setReferencesLoading(true)
    setReferencesError(false)

    void Promise.all([
      loadCategories(),
      loadBrands()
    ]).then(([categoryRows, brandRows]) => {
      if (cancelled) return

      setCategories(categoryRows)
      setBrands(brandRows)
    }).catch(() => {
      if (!cancelled) {
        setReferencesError(true)
      }
    }).finally(() => {
      if (!cancelled) {
        setReferencesLoading(false)
      }
    })

    return () => {
      cancelled = true
    }
  }, [
    identityKey,
    referencesRevision
  ])

  const resetFilters = (): void => {
    setSearchText('')

    list.setQuery((current) => ({
      ...current,
      page: 1,
      search: '',
      status: 'ALL',
      kind: 'ALL',
      categoryId: undefined,
      brandId: undefined
    }))
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-4">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <Package
              size={24}
              aria-hidden="true"
            />
          </div>

          <div>
            <h1 className="text-2xl font-bold tracking-tight text-content">
              {t('title')}
            </h1>

            <p className="mt-2 text-sm leading-7 text-content-secondary">
              {t('subtitle')}
            </p>
          </div>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => navigate('/products/new')}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-brand"
          >
            <Plus
              size={18}
              aria-hidden="true"
            />

            {t('newProduct')}
          </button>
        )}
      </header>

      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <label className="sm:col-span-2 xl:col-span-3">
            <span className="mb-2 block text-xs font-semibold text-content-secondary">
              {t('filters.search')}
            </span>

            <div className="relative">
              <Search
                size={18}
                className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-content-muted"
                aria-hidden="true"
              />

              <input
                type="search"
                maxLength={100}
                value={searchText}
                onChange={(event) =>
                  setSearchText(event.target.value)
                }
                placeholder={t('filters.searchPlaceholder')}
                className={`${fieldClass} ps-10`}
              />
            </div>
          </label>

          <label>
            <span className="mb-2 block text-xs font-semibold text-content-secondary">
              {t('filters.status')}
            </span>

            <select
              value={list.query.status ?? 'ALL'}
              onChange={(event) =>
                list.setQuery((current) => ({
                  ...current,
                  page: 1,
                  status: event.target.value as
                    ProductStatus | 'ALL'
                }))
              }
              className={fieldClass}
            >
              <option value="ALL">
                {t('filters.allStatuses')}
              </option>

              {PRODUCT_STATUSES.map((status) => (
                <option
                  key={status}
                  value={status}
                >
                  {t(`statuses.${status}`)}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span className="mb-2 block text-xs font-semibold text-content-secondary">
              {t('filters.kind')}
            </span>

            <select
              value={list.query.kind ?? 'ALL'}
              onChange={(event) =>
                list.setQuery((current) => ({
                  ...current,
                  page: 1,
                  kind: event.target.value as
                    ProductKind | 'ALL'
                }))
              }
              className={fieldClass}
            >
              <option value="ALL">
                {t('filters.allKinds')}
              </option>

              {PRODUCT_KINDS.map((kind) => (
                <option
                  key={kind}
                  value={kind}
                >
                  {t(`kinds.${kind}`)}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span className="mb-2 block text-xs font-semibold text-content-secondary">
              {t('filters.category')}
            </span>

            <select
              value={list.query.categoryId ?? ''}
              disabled={referencesLoading || referencesError}
              onChange={(event) =>
                list.setQuery((current) => ({
                  ...current,
                  page: 1,
                  categoryId:
                    event.target.value || undefined
                }))
              }
              className={fieldClass}
            >
              <option value="">
                {t('filters.allCategories')}
              </option>

              {categories.map((category) => (
                <option
                  key={category.id}
                  value={category.id}
                >
                  {category.name} ({category.code})
                </option>
              ))}
            </select>
          </label>

          <label>
            <span className="mb-2 block text-xs font-semibold text-content-secondary">
              {t('filters.brand')}
            </span>

            <select
              value={list.query.brandId ?? ''}
              disabled={referencesLoading || referencesError}
              onChange={(event) =>
                list.setQuery((current) => ({
                  ...current,
                  page: 1,
                  brandId:
                    event.target.value || undefined
                }))
              }
              className={fieldClass}
            >
              <option value="">
                {t('filters.allBrands')}
              </option>

              {brands.map((brand) => (
                <option
                  key={brand.id}
                  value={brand.id}
                >
                  {brand.name} ({brand.code})
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={resetFilters}
            className="min-h-10 rounded-xl border border-line px-4 text-xs font-semibold text-content hover:bg-surface-secondary"
          >
            {t('actions.clear')}
          </button>

          <button
            type="button"
            onClick={() => {
              list.refresh()
              setReferencesRevision((current) => current + 1)
            }}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line px-4 text-xs font-semibold text-content hover:bg-surface-secondary"
          >
            <RefreshCw
              size={15}
              aria-hidden="true"
            />

            {t('actions.refresh')}
          </button>
        </div>

        {referencesError && (
          <p
            role="alert"
            className="mt-4 text-xs text-danger"
          >
            {t('errors.unknown')}
          </p>
        )}
      </section>

      <ProductTable
        items={list.items}
        loading={list.loading}
        error={list.error}
        page={list.query.page}
        pageSize={list.query.pageSize}
        total={list.total}
        canEdit={canManage}
        onRetry={list.refresh}
        onPageChange={(page) =>
          list.setQuery((current) => ({
            ...current,
            page
          }))
        }
        onOpen={(product) =>
          navigate(`/products/${product.id}`)
        }
        onEdit={(product) =>
          navigate(`/products/${product.id}/edit`)
        }
      />
    </div>
  )
}

export default function ProductsPage(): React.JSX.Element | null {
  const [translationsReady, setTranslationsReady] =
    useState(false)

  useEffect(() => {
    ensureProductsTranslations()
    setTranslationsReady(true)
  }, [])

  if (!translationsReady) {
    return null
  }

  return (
    <WorkspaceLayout
      requiredPermission={{
        code: PRODUCT_UI_PERMISSIONS.VIEW,
        scope: 'TENANT'
      }}
    >
      {({ auth, workspace }) => (
        <ProductsContent
          key={`${auth.identity.tenantId}:${auth.identity.userId}`}
          auth={auth}
          workspace={workspace}
        />
      )}
    </WorkspaceLayout>
  )
}