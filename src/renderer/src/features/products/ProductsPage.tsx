// src/renderer/src/features/products/ProductsPage.tsx

import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'

import { Plus, RefreshCw, Search, X } from 'lucide-react'

import { useTranslation } from 'react-i18next'

import type { AuthLoginResult } from '../../../../shared/contracts/auth'

import type { WorkspaceContextResult } from '../../../../shared/contracts/workspace'

import type { CatalogCategory, CatalogBrand } from '../../../../shared/contracts/catalog'

import type { ProductKind, ProductStatus } from '../../../../shared/contracts/products'

import { PRODUCT_KINDS, PRODUCT_STATUSES, PRODUCT_METHODS, isMatchingProductStock } from '../../../../shared/contracts/products'

import { hasNavigationPermission } from '../../app/navigation/registry'

import { useSettings } from '../settings/SettingsProvider'
import WorkspaceLayout from '../workspace/WorkspaceLayout'
import { catalogApi } from '../catalog/hooks/useCatalog'

import { DEFAULT_PRODUCT_PAGE_SIZE, useProductsList, invokeProductRpc, productErrorKey } from './hooks/useProducts'

import ProductTable from './components/ProductTable'
import type { ProductStockResult, ProductStockRequest } from '../../../../shared/contracts/products'
import { PRODUCT_UI_PERMISSIONS } from './navigation'
import { ensureProductsTranslations } from './routes'

ensureProductsTranslations()

const fieldClass =
  'min-h-10 w-full min-w-0 rounded-lg border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const buttonClass =
  'inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-line px-3 text-xs font-medium text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand'

async function collect<T extends { id: string }>(
  load: (page: number) => Promise<{
    items: T[]
    total: number
  }>,
  cancelled: () => boolean
): Promise<T[]> {
  const rows = new Map<string, T>()

  for (let page = 1; page <= 1000000; page += 1) {
    if (cancelled()) return []

    const result = await load(page)

    for (const item of result.items) {
      rows.set(item.id, item)
    }

    if (result.items.length === 0 || page * 100 >= result.total) {
      break
    }
  }

  return Array.from(rows.values())
}

function ProductsContent({
  auth,
  workspace
}: {
  auth: AuthLoginResult
  workspace: WorkspaceContextResult
}): React.JSX.Element {
  const { t } = useTranslation('products')
  const navigate = useNavigate()
  const { snapshot } = useSettings()

  const identityKey = `${auth.identity.tenantId}:${auth.identity.userId}`

  const canManage = hasNavigationPermission(workspace, {
    code: PRODUCT_UI_PERMISSIONS.MANAGE,
    scope: 'TENANT'
  })

  const configured = snapshot?.preferences.defaultPageSize ?? DEFAULT_PRODUCT_PAGE_SIZE

  const pageSize = Number.isFinite(configured)
    ? Math.max(1, Math.min(100, Math.trunc(configured)))
    : DEFAULT_PRODUCT_PAGE_SIZE

  const list = useProductsList(identityKey, {
    page: 1,
    pageSize,
    search: '',
    status: 'ALL',
    kind: 'ALL'
  })

  const { setQuery, refresh } = list
  const branch = workspace.branches.find(b=>b.id===workspace.activeBranchId)
  const canReadStock = !!branch && ['inventory.balances.view','warehouses.view'].every(code=>workspace.permissions.some(p=>p.code===code && (p.scope==='TENANT' || p.legalEntityId===branch.legalEntityId && (p.scope==='LEGAL_ENTITY' || p.scope==='BRANCH' && p.branchId===branch.id))))
  const productIds = list.items.map(row=>row.id).join(',')
  const stockKey = branch && canReadStock && productIds && !list.loading && !list.error ? JSON.stringify({legalEntityId:branch.legalEntityId,branchId:branch.id,productIds:productIds.split(',')}) : null
  const [stockState,setStockState] = useState<{key:string;data:ProductStockResult|null;error:string|null}>({key:'',data:null,error:null})
  const [stockRevision,setStockRevision] = useState(0)
  const currentStockKey = `${identityKey}:${stockRevision}:${stockKey}`
  useEffect(()=>{
    if (!stockKey) return
    let active=true
    const request=JSON.parse(stockKey) as ProductStockRequest
    void invokeProductRpc<unknown>(PRODUCT_METHODS.STOCK,request).then(result=>{
      if(!isMatchingProductStock(result,request,auth.identity.tenantId))throw new Error('INVALID_RESPONSE')
      if(active)setStockState({key:currentStockKey,data:result,error:null})
    }).catch((error:unknown)=>{if(active)setStockState({key:currentStockKey,data:null,error:productErrorKey(error)})})
    return ()=>{active=false}
  },[stockKey,currentStockKey,auth.identity.tenantId])
  const stockCurrent=stockState.key===currentStockKey && stockKey!==null


  const [search, setSearch] = useState('')

  const [categories, setCategories] = useState<CatalogCategory[]>([])

  const [brands, setBrands] = useState<CatalogBrand[]>([])

  const [referenceLoading, setReferenceLoading] = useState(true)

  const [referenceError, setReferenceError] = useState(false)

  const [revision, setRevision] = useState(0)

  useEffect(() => {
    setQuery((current) =>
      current.pageSize === pageSize
        ? current
        : {
            ...current,
            page: 1,
            pageSize
          }
    )
  }, [pageSize, setQuery])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery((current) =>
        (current.search ?? '') === search.trim()
          ? current
          : {
              ...current,
              search: search.trim(),
              page: 1
            }
      )
    }, 250)

    return () => window.clearTimeout(timer)
  }, [search, setQuery])

  useEffect(() => {
    let cancelled = false

    setReferenceLoading(true)
    setReferenceError(false)

    void Promise.all([
      collect(
        (page) =>
          catalogApi.categories.list({
            page,
            pageSize: 100,
            status: 'ACTIVE',
            search: ''
          }),
        () => cancelled
      ),

      collect(
        (page) =>
          catalogApi.brands.list({
            page,
            pageSize: 100,
            status: 'ACTIVE',
            search: ''
          }),
        () => cancelled
      )
    ])
      .then(([categoryRows, brandRows]) => {
        if (!cancelled) {
          setCategories(categoryRows)
          setBrands(brandRows)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setReferenceError(true)
        }
      })
      .finally(() => {
        if (!cancelled) {
          setReferenceLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [identityKey, revision])

  useEffect(() => {
    if (list.loading || list.error) return

    const lastPage = Math.max(1, Math.ceil(list.total / pageSize))

    if (list.query.page > lastPage) {
      setQuery((current) => ({
        ...current,
        page: lastPage
      }))
    }
  }, [list.loading, list.error, list.total, list.query.page, pageSize, setQuery])

  function reset(): void {
    setSearch('')

    setQuery({
      page: 1,
      pageSize,
      search: '',
      status: 'ALL',
      kind: 'ALL'
    })
  }

  function reload(): void {
    refresh()
    setStockRevision(value=>value+1)
    setRevision((value) => value + 1)
  }

  const filtered = Boolean(
    search ||
    list.query.categoryId ||
    list.query.brandId ||
    (list.query.kind && list.query.kind !== 'ALL') ||
    (list.query.status && list.query.status !== 'ALL')
  )

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-content">{t('title')}</h1>

          {branch && <p className="text-xs text-content-secondary">{branch.name}</p>}
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => navigate('/products/new')}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-brand"
          >
            <Plus size={18} aria-hidden="true" />
            {t('newProduct')}
          </button>
        )}
      </header>

      <section className="space-y-3 rounded-xl border border-line bg-surface p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <Search
              size={17}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-content-muted"
              aria-hidden="true"
            />

            <input
              type="search"
              aria-label={t('filters.search')}
              maxLength={100}
              value={search}
              placeholder={`${t('fields.name')} / ${t('fields.code')}`}
              onChange={(event) => setSearch(event.target.value)}
              className={`${fieldClass} ps-10`}
            />
          </div>

          {filtered && (
            <button type="button" className={buttonClass} onClick={reset}>
              <X size={15} />
              {t('actions.clear')}
            </button>
          )}

          <button
            type="button"
            className={buttonClass}
            onClick={reload}
            title={t('actions.refresh')}
            aria-label={t('actions.refresh')}
          >
            <RefreshCw size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <select
            aria-label={t('filters.status')}
            className={fieldClass}
            value={list.query.status ?? 'ALL'}
            onChange={(event) =>
              setQuery((current) => ({
                ...current,
                status: event.target.value as ProductStatus | 'ALL',
                page: 1
              }))
            }
          >
            <option value="ALL">{t('filters.allStatuses')}</option>

            {PRODUCT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(`statuses.${status}`)}
              </option>
            ))}
          </select>

          <select
            aria-label={t('filters.category')}
            className={fieldClass}
            disabled={referenceLoading || referenceError}
            value={list.query.categoryId ?? ''}
            onChange={(event) => {
              const value = event.target.value

              setQuery((current) => {
                const next = {
                  ...current,
                  page: 1
                }

                if (value) {
                  next.categoryId = value
                } else {
                  delete next.categoryId
                }

                return next
              })
            }}
          >
            <option value="">{t('filters.allCategories')}</option>

            {list.query.categoryId &&
              !categories.some((row) => row.id === list.query.categoryId) && (
                <option value={list.query.categoryId}>{list.query.categoryId}</option>
              )}

            {categories.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>

          <select
            aria-label={t('filters.brand')}
            className={fieldClass}
            disabled={referenceLoading || referenceError}
            value={list.query.brandId ?? ''}
            onChange={(event) => {
              const value = event.target.value

              setQuery((current) => {
                const next = {
                  ...current,
                  page: 1
                }

                if (value) {
                  next.brandId = value
                } else {
                  delete next.brandId
                }

                return next
              })
            }}
          >
            <option value="">{t('filters.allBrands')}</option>

            {list.query.brandId && !brands.some((row) => row.id === list.query.brandId) && (
              <option value={list.query.brandId}>{list.query.brandId}</option>
            )}

            {brands.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>

          <select
            aria-label={t('filters.kind')}
            className={fieldClass}
            value={list.query.kind ?? 'ALL'}
            onChange={(event) =>
              setQuery((current) => ({
                ...current,
                kind: event.target.value as ProductKind | 'ALL',
                page: 1
              }))
            }
          >
            <option value="ALL">{t('filters.allKinds')}</option>

            {PRODUCT_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {t(`kinds.${kind}`)}
              </option>
            ))}
          </select>
        </div>

        {referenceError && (
          <p role="alert" className="text-xs text-danger">
            {t('errors.unknown')}{' '}
            <button
              type="button"
              className="underline"
              onClick={() => setRevision((value) => value + 1)}
            >
              {t('actions.retry')}
            </button>
          </p>
        )}
      </section>

      {stockCurrent && stockState.error && <p role="alert" className="text-xs text-danger">{t(stockState.error)} · <bdi>products.stock</bdi> <button type="button" className="underline" onClick={()=>setStockRevision(v=>v+1)}>{t('actions.retry')}</button></p>}
      <ProductTable
        stock={stockCurrent ? stockState.data?.items : undefined}
        stockLoading={!!stockKey&&!stockCurrent}
        items={list.items}
        total={list.total}
        page={list.query.page}
        pageSize={list.query.pageSize}
        loading={list.loading}
        error={list.error}
        canEdit={canManage}
        onRetry={reload}
        onPageChange={(page) =>
          setQuery((current) => ({
            ...current,
            page
          }))
        }
        onOpen={(product) => navigate(`/products/${product.id}`)}
        onEdit={(product) => navigate(`/products/${product.id}/edit`)}
      />
    </div>
  )
}

export default function ProductsPage(): React.JSX.Element {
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
