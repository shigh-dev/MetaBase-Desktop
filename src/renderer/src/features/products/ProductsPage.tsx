// src/renderer/src/features/products/ProductsPage.tsx

import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'

import { Plus, RefreshCw, Search, X } from 'lucide-react'

import { useTranslation } from 'react-i18next'

import type { AuthLoginResult } from '../../../../shared/contracts/auth'

import type { WorkspaceContextResult } from '../../../../shared/contracts/workspace'

import type { ProductRecord, ProductReference } from '../../../../shared/contracts/products'

import { PRODUCT_METHODS, isMatchingProductStock } from '../../../../shared/contracts/products'

import { hasNavigationPermission } from '../../app/navigation/registry'

import { useSettings } from '../settings/SettingsProvider'
import WorkspaceLayout from '../workspace/WorkspaceLayout'

import { DEFAULT_PRODUCT_PAGE_SIZE, useProductsList, invokeProductRpc, productErrorKey, useProductInvalidation, PRODUCT_STOCK_TOPICS } from './hooks/useProducts'

import ProductTable from './components/ProductTable'
import ProductDeleteDialog from './components/ProductDeleteDialog'
import ProductCategoryPicker from './components/ProductCategoryPicker'
import type { ProductStockResult, ProductStockRequest } from '../../../../shared/contracts/products'
import { PRODUCT_UI_PERMISSIONS } from './navigation'
import { ensureProductsTranslations } from './routes'

ensureProductsTranslations()

const fieldClass =
  'min-h-10 w-full min-w-0 rounded-app-sm border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const buttonClass =
  'inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-app-sm border border-line px-3 text-xs font-medium text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand'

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
    status: 'VISIBLE',
    kind: 'ALL'
  })

  const { setQuery, refresh } = list
  const branch = workspace.branches.find(b=>b.id===workspace.activeBranchId)
  const canReadStock = !!branch && ['inventory.balances.view','warehouses.view'].every(code=>workspace.permissions.some(p=>p.code===code && (p.scope==='TENANT' || p.legalEntityId===branch.legalEntityId && (p.scope==='LEGAL_ENTITY' || p.scope==='BRANCH' && p.branchId===branch.id))))
  const productIds = list.items.map(row=>row.id).join(',')
  const stockKey = branch && canReadStock && productIds && !list.loading && !list.refreshing && !list.error ? JSON.stringify({legalEntityId:branch.legalEntityId,branchId:branch.id,productIds:productIds.split(',')}) : null
  const [stockState,setStockState] = useState<{key:string;data:ProductStockResult|null;error:string|null}>({key:'',data:null,error:null})
  const [stockRevision,setStockRevision] = useState(0)
  const stockEpoch = useRef(0)
  const refreshStock = useCallback(() => { stockEpoch.current += 1; setStockRevision(value => value + 1) }, [])
  const clearStock = useCallback(() => { setStockState({key:'',data:null,error:null}); refreshStock() }, [refreshStock])
  useProductInvalidation(identityKey, refreshStock, clearStock, PRODUCT_STOCK_TOPICS, canReadStock)
  useEffect(() => { if (!canReadStock) setStockState({key:'',data:null,error:null}) }, [canReadStock])
  const currentStockKey = `${identityKey}:${stockRevision}:${stockKey}`
  useEffect(()=>{
    if (!stockKey) return
    let active=true
    const epoch = ++stockEpoch.current
    const request=JSON.parse(stockKey) as ProductStockRequest
    void invokeProductRpc<unknown>(PRODUCT_METHODS.STOCK,request).then(result=>{
      if(!isMatchingProductStock(result,request,auth.identity.tenantId))throw new Error('INVALID_RESPONSE')
      if(active && stockEpoch.current === epoch)setStockState({key:currentStockKey,data:result,error:null})
    }).catch((error:unknown)=>{if(active && stockEpoch.current === epoch)setStockState({key:currentStockKey,data:null,error:productErrorKey(error)})})
    return ()=>{active=false}
  },[stockKey,currentStockKey,auth.identity.tenantId])
  const stockCurrent=stockState.key===currentStockKey && stockKey!==null


  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<ProductReference | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ProductRecord | null>(null)
  useEffect(() => { if (!canManage) setDeleteTarget(null) }, [canManage])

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
    setCategory(null)

    setQuery({
      page: 1,
      pageSize,
      search: '',
      status: 'VISIBLE',
      kind: 'ALL'
    })
  }

  function reload(): void {
    refresh()
    refreshStock()
  }

  const filtered = Boolean(search || category || list.query.status === 'ARCHIVED')

  function deleteProduct(product: ProductRecord): void {
    if (!canManage || product.isSystemProtected || deleteTarget || list.loading || list.refreshing || list.error) return
    setDeleteTarget(product)
  }

  return (
    <div className="space-y-3">
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-content">{t('title')}</h1>

          {branch && <p className="text-xs text-content-secondary">{branch.name}</p>}
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => navigate('/products/new')}
            className="inline-flex min-h-10 items-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand hover:opacity-90 focus-visible:outline-2 focus-visible:outline-brand"
          >
            <Plus size={18} aria-hidden="true" />
            {t('newProduct')}
          </button>
        )}
      </header>

      <section className="mb-panel grid items-end gap-3 p-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(14rem,1fr)]">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 basis-44">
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

        <div className="min-w-0">
          <ProductCategoryPicker identityKey={identityKey} value={category} label={t('filters.category')}
            emptyLabel={t('filters.allCategories')} onChange={value => {
              setCategory(value)
              setQuery(current => ({ ...current, categoryId: value?.id, page: 1 }))
            }} />
        </div>
      </section>

      {stockCurrent && stockState.error && <p role="alert" className="text-xs text-danger">{t(stockState.error)} <button type="button" className="underline" onClick={refreshStock}>{t('actions.retry')}</button></p>}
      {deleteTarget && canManage && <ProductDeleteDialog key={`${identityKey}:${deleteTarget.id}:${deleteTarget.version}`} product={deleteTarget}
        onClose={() => setDeleteTarget(null)} onDeleted={() => { setDeleteTarget(null); reload() }} />}
      {canManage && <div className="space-y-2">
        <button type="button" className={buttonClass} onClick={() => setQuery(current => ({ ...current, page: 1, status: current.status === 'ARCHIVED' ? 'VISIBLE' : 'ARCHIVED' }))}>
          {t(list.query.status === 'ARCHIVED' ? 'actions.showActiveProducts' : 'actions.showArchivedProducts')}
        </button>
        {list.query.status === 'ARCHIVED' && !list.loading && !list.refreshing && !list.error && list.items.filter(product => !product.isSystemProtected).map(product => (
          <div key={product.id} className="flex flex-wrap items-center justify-between gap-2">
            <span>{product.name} · <bdi>{product.code}</bdi></span>
            <button type="button" className={buttonClass} disabled={!!deleteTarget} onClick={() => deleteProduct(product)}>{t('actions.repairOpening')}</button>
          </div>
        ))}
      </div>}
      <ProductTable
        stock={stockCurrent ? stockState.data?.items : undefined}
        stockLoading={canReadStock && (list.refreshing || (!!stockKey && !stockCurrent))}
        items={list.items}
        total={list.total}
        page={list.query.page}
        pageSize={list.query.pageSize}
        loading={list.loading}
        error={list.error}
        canEdit={canManage}
        deleting={!!deleteTarget || list.refreshing}
        onDelete={deleteProduct}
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
