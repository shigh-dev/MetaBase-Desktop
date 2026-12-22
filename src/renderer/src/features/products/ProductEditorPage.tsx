// src/renderer/src/features/products/ProductEditorPage.tsx

import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import {
  Link,
  useLocation,
  useNavigate,
  useParams
} from 'react-router'

import {
  ArrowLeft,
  ArrowLeftRight,
  FileText,
  Images,
  Layers,
  ListChecks,
  Pencil,
  Ruler,
  SlidersHorizontal,
  PackagePlus,
  Tags,
  Trash2,
  Warehouse
} from 'lucide-react'

import { useTranslation } from 'react-i18next'

import type {
  AuthLoginResult
} from '../../../../shared/contracts/auth'

import type {
  WorkspaceContextResult
} from '../../../../shared/contracts/workspace'

import type {
  ProductRecord,
  ProductOpeningStockResult
} from '../../../../shared/contracts/products'

import { isProductId } from '../../../../shared/contracts/products'

import {
  hasNavigationPermission
} from '../../app/navigation/registry'

import { useSettings } from '../settings/SettingsProvider'
import WorkspaceLayout from '../workspace/WorkspaceLayout'

import { useProductMutation, useProductDetails } from './hooks/useProducts'

import { setProductMinimum } from './hooks/useProductCenter'
import { inventoryFormatScaled } from '../inventory/hooks/useInventoryResources'
import ProductCenterActions from './components/ProductCenterActions'
import ProductPriceBatchDialog from './components/ProductPriceBatchDialog'
import ProductCenterHistory from './components/ProductCenterHistory'
import ProductStockActionDialog from './components/ProductStockActionDialog'
import ProductDetails from './components/ProductDetails'
import ProductDeleteDialog from './components/ProductDeleteDialog'
import ProductForm from './components/ProductForm'
import ProductVariantManager from './components/ProductVariantManager'
import ProductAttributeManager from './components/ProductAttributeManager'
import ProductAttributeValueEditor from './components/ProductAttributeValueEditor'
import ProductUnitManager from './components/ProductUnitManager'
import ProductConversionManager from './components/ProductConversionManager'
import ProductMediaManager from './components/ProductMediaManager'

import { isPresetProductUnit } from './product-presentation'
import { PRODUCT_UI_PERMISSIONS } from './navigation'
import { ensureProductsTranslations } from './routes'
import DirectPurchaseForm from '../purchasing/components/DirectPurchaseForm'
import { ensurePurchasingTranslations } from '../purchasing/routes'

ensureProductsTranslations()
ensurePurchasingTranslations()

type Section =
  | 'general'
  | 'media'
  | 'variants'
  | 'attributes'
  | 'attributeValues'
  | 'units'
  | 'conversions'

interface SavedNavigationState {
  identityKey: string
  product: ProductRecord
}

const buttonClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-sm border border-line px-3 text-xs font-semibold text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const primarySections = [
  { id: 'general', icon: FileText },
  { id: 'media', icon: Images }
] as const

const variantSection = {
  id: 'variants',
  icon: Layers
} as const

const attributeSections = [
  { id: 'attributes', icon: ListChecks },
  { id: 'attributeValues', icon: SlidersHorizontal }
] as const

const legacySections = [
  { id: 'units', icon: Ruler },
  { id: 'conversions', icon: ArrowLeftRight }
] as const

function ProductEditorContent({
  auth,
  workspace
}: {
  auth: AuthLoginResult
  workspace: WorkspaceContextResult
}): React.JSX.Element {
  const { t, i18n } = useTranslation('products')

  const navigate = useNavigate()
  const location = useLocation()

  const params = useParams<{
    productId?: string
  }>()

  const { snapshot } = useSettings()

  const identityKey =
    `${auth.identity.tenantId}:${auth.identity.userId}`

  const isCreate =
    location.pathname === '/products/new'

  const isEdit =
    !isCreate &&
    location.pathname.endsWith('/edit')

  const requestedId =
    isCreate
      ? null
      : params.productId ?? null

  const productId =
    requestedId !== null &&
    isProductId(requestedId)
      ? requestedId
      : null

  const savedState =
    location.state as SavedNavigationState | null

  const initialProduct =
    savedState?.identityKey === identityKey &&
    savedState.product?.id === productId &&
    savedState.product.tenantId === auth.identity.tenantId &&
    Number.isSafeInteger(savedState.product.version)
      ? savedState.product
      : null

  const details = useProductDetails(
    productId,
    identityKey,
    initialProduct
  )

  const product = details.product
  const [replenish,setReplenish]=useState(false)
  const [purchaseNotice,setPurchaseNotice]=useState<string|null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ProductRecord | null>(null)
  const tr=(fa:string,ps:string,en:string)=>i18n.language.startsWith('ps')?ps:i18n.language.startsWith('en')?en:fa
  const branch=workspace.branches.find(row=>row.id===(new URLSearchParams(location.search).get('branchId')??workspace.activeBranchId))
  const [stockOpen,setStockOpen]=useState(false)
  const [historyOpen,setHistoryOpen]=useState(false)
  const [priceOpen,setPriceOpen]=useState(false)
  const canPrice=!!branch&&['pricing.view','pricing.items.manage'].every(code=>workspace.permissions.some(p=>p.code===code&&(p.scope==='TENANT'||p.scope==='LEGAL_ENTITY'&&p.legalEntityId===branch.legalEntityId)))
  const requestedWarehouseId=new URLSearchParams(location.search).get('warehouseId')??''
  const branchSuffix='?'+new URLSearchParams({branchId:branch?.id??'',...(requestedWarehouseId&&branch?{warehouseId:requestedWarehouseId}:{})}).toString()

  const branchCan=(code:string)=>!!branch&&workspace.permissions.some(p=>p.code===code&&(p.scope==='TENANT'||p.legalEntityId===branch.legalEntityId&&(p.scope==='LEGAL_ENTITY'||p.scope==='BRANCH'&&p.branchId===branch.id)))
  const canReplenish = !!branch && ['purchasing.orders.manage','purchasing.receipts.manage','purchasing.invoices.manage','purchasing.invoices.view','purchasing.receipts.local','purchasing.invoices.local','purchasing.invoices.post','inventory.balances.view','accounting.posting.manage'].every(branchCan) && workspace.permissions.some(p=>p.code==='settings.manage'&&p.scope==='TENANT') && workspace.roles.some(role=>role.code==='OWNER'&&role.scope==='TENANT')
  function deleteProduct(record: ProductRecord): void {
    if (deleteTarget || record.isSystemProtected || !canManage || details.refreshing || details.error) return
    setDeleteTarget(record)
  }


  const [tab, setTab] =
    useState<Section>('general')

  const [advanced, setAdvanced] =
    useState(false)

  const [notice, setNotice] =
    useState<string | null>(
      initialProduct ? 'messages.saved' : null
    )

  useEffect(() => {
    setTab('general')
    setAdvanced(false)
    setReplenish(false)
    setStockOpen(false)
    setHistoryOpen(false)
    setPriceOpen(false)
    setDeleteTarget(null)
    setPurchaseNotice(null)

    setNotice(
      initialProduct ? 'messages.saved' : null
    )
  }, [identityKey, productId, initialProduct])

  const permission = (code: string): boolean =>
    hasNavigationPermission(workspace, {
      code,
      scope: 'TENANT'
    })

  const canManage =
    permission(PRODUCT_UI_PERMISSIONS.MANAGE)
  useEffect(() => { if (!canManage) setDeleteTarget(null) }, [canManage])

  const readOnly =
    product?.isSystemProtected === true ||
    product?.status === 'ARCHIVED'

  const editable = isEdit && !readOnly

  const showVariants =
    product?.hasVariants === true ||
    (product?.variantCount ?? 0) > 0

  const showLegacy =
    product !== null &&
    !isPresetProductUnit(product)

  const options = [
    ...primarySections,

    ...(showVariants
      ? [variantSection]
      : []),

    ...(advanced
      ? attributeSections
      : []),

    ...(advanced && showLegacy
      ? legacySections
      : [])
  ]

  const selected: Section =
    options.some((section) => section.id === tab)
      ? tab
      : 'general'

  const configured =
    snapshot?.preferences.defaultPageSize ?? 25

  const pageSize = Number.isFinite(configured)
    ? Math.max(1, Math.min(100, Math.trunc(configured)))
    : 25

  const rtl = !i18n.language.startsWith('en')

  function saved(record: ProductRecord, opening?: ProductOpeningStockResult | null): void {
    if (record.tenantId !== auth.identity.tenantId) {
      return
    }

    toast.success(t(isCreate ? opening?.status === 'POSTED' ? 'opening.posted' : opening?.status === 'IN_PROGRESS' ? 'opening.pending' : 'messages.created' : 'messages.updated'))
    if (isCreate) {
      navigate(`/products/${record.id}`+branchSuffix, {
        replace: true,

        state: {
          identityKey,
          product: record
        } satisfies SavedNavigationState
      })

      return
    }

    details.acceptProduct(record)
    setNotice('messages.saved')
  }

  function cancel(): void {
    navigate(
      isCreate || !productId
        ? '/products'+branchSuffix
        : `/products/${productId}`+branchSuffix
    )
  }

  function changed(): void {
    details.refresh()
    setNotice(null)
  }

  function renderSection(
    record: ProductRecord
  ): React.JSX.Element {
    const common = {
      product: record,
      identityKey,
      pageSize,
      onChanged: changed
    }

    const key = `${identityKey}:${record.id}`

    switch (selected) {
      case 'general':
        return editable && canManage ? (
          <ProductForm
            key={`${key}:form`}
            product={record}
            identityKey={identityKey}
            canManage={canManage && !details.error && !details.refreshing}
            onSaved={saved}
            onCancel={cancel}
          />
        ) : (
          <ProductDetails product={record} />
        )

      case 'media':
        return (
          <ProductMediaManager
            key={`${key}:media`}
            {...common}
            pageSize={Math.min(pageSize, 24)}
            canManage={
              editable &&
              permission(PRODUCT_UI_PERMISSIONS.MEDIA_MANAGE)
            }
          />
        )

      case 'variants':
        return (
          <ProductVariantManager
            key={`${key}:variants`}
            {...common}
            canManage={
              editable &&
              record.hasVariants &&
              permission(PRODUCT_UI_PERMISSIONS.VARIANTS_MANAGE)
            }
          />
        )

      case 'attributes':
        return (
          <ProductAttributeManager
            key={`${key}:attributes`}
            identityKey={identityKey}
            pageSize={pageSize}
            onChanged={changed}
            canManage={
              editable &&
              permission(PRODUCT_UI_PERMISSIONS.ATTRIBUTES_MANAGE)
            }
          />
        )

      case 'attributeValues':
        return (
          <ProductAttributeValueEditor
            key={`${key}:values`}
            {...common}
            canManage={
              editable &&
              permission(PRODUCT_UI_PERMISSIONS.ATTRIBUTES_MANAGE)
            }
          />
        )

      case 'units':
        return (
          <ProductUnitManager
            key={`${key}:units`}
            {...common}
            canManage={
              editable &&
              permission(PRODUCT_UI_PERMISSIONS.UNITS_MANAGE)
            }
          />
        )

      case 'conversions':
        return (
          <ProductConversionManager
            key={`${key}:conversions`}
            {...common}
            canManage={
              editable &&
              permission(PRODUCT_UI_PERMISSIONS.UNITS_MANAGE)
            }
          />
        )
    }
  }

  if (isCreate && !canManage) {
    return (
      <p
        role="alert"
        className="rounded-app-md border border-line bg-surface p-4 text-sm text-danger"
      >
        {t('messages.noPermission')}
      </p>
    )
  }

  if (!isCreate && details.loading && !product) {
    return (
      <div
        role="status"
        className="flex min-h-48 items-center justify-center gap-3 rounded-app-md border border-line bg-surface text-sm text-content-secondary"
      >
        <span className="size-5 animate-spin rounded-full border-2 border-line border-t-brand" />

        {t('table.loading')}
      </div>
    )
  }

  if (!isCreate && (!productId || !product)) {
    return (
      <div className="space-y-3 rounded-app-md border border-line bg-surface p-4">
        <p role="alert" className="text-sm text-danger">
          {t(details.error ?? 'errors.notFound')}
        </p>

        <div className="flex gap-2">
          {productId && (
            <button
              type="button"
              className={buttonClass}
              onClick={details.refresh}
            >
              {t('actions.retry')}
            </button>
          )}

          <button
            type="button"
            className={buttonClass}
            onClick={() => navigate('/products'+branchSuffix)}
          >
            {t('actions.back')}
          </button>
        </div>
      </div>
    )
  }

  if(replenish && branch && product && canReplenish && product.trackInventory && product.isPurchasable && product.status==='ACTIVE' && !product.isSystemProtected){
    return <div className="space-y-3">
      <DirectPurchaseForm key={`${identityKey}:${branch.id}:${product.id}`} identityKey={identityKey} scope={{legalEntityId:branch.legalEntityId,branchId:branch.id}}
        initialProduct={{id:product.id,code:product.code,name:product.name}} onCancel={()=>setReplenish(false)}
        onSaved={result=>{setReplenish(false);setPurchaseNotice(result.invoiceCode);details.refresh()}}/>
    </div>
  }
  return (
    <div
      className="space-y-3"
      aria-busy={details.refreshing}
    >
      <ProductCenterActions workspace={workspace}/>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => navigate('/products'+branchSuffix)}
            className="mb-2 inline-flex items-center gap-1.5 text-xs text-content-secondary hover:text-brand focus-visible:outline-2 focus-visible:outline-brand"
          >
            <ArrowLeft
              size={15}
              className={rtl ? 'rotate-180' : ''}
            />

            {t('title')}
          </button>

          <h1 className="break-words text-xl font-semibold tracking-tight text-content">
            {product?.name ?? t('newProduct')}
          </h1>

          {product && (
            <p className="mt-1 text-xs text-content-secondary">
              <bdi>{product.code}</bdi>
            </p>
          )}
        </div>

        {product && (
          <div className="flex flex-wrap gap-2">
            {product.trackInventory && branchCan('inventory.balances.view')&&branchCan('warehouses.view') && <button type="button" className={buttonClass} title={tr('موجودی گدام','د ګدام زېرمه','Warehouse stock')} aria-label={tr('موجودی گدام','د ګدام زېرمه','Warehouse stock')} onClick={()=>setStockOpen(v=>!v)}><Warehouse size={17}/></button>}
            {!isEdit && product.trackInventory && product.isPurchasable && product.status==='ACTIVE' && !product.isSystemProtected && canReplenish && <button type="button" className={buttonClass} title={tr('افزایش موجودی از خرید','له پېرود څخه زېرمه زیاته کړئ','Replenish through purchasing')} onClick={()=>{setPurchaseNotice(null);setReplenish(true)}}><PackagePlus size={17}/>{tr('افزایش موجودی','زېرمه زیاتول','Replenish')}</button>}
            {canManage&&!product.isSystemProtected&&!isEdit&&<button type="button" disabled={!!deleteTarget||details.refreshing||!!details.error} className={`${buttonClass} text-danger`} title={tr('حذف دائمی','دایمي حذف','Delete permanently')} aria-label={tr('حذف دائمی','دایمي حذف','Delete permanently')} onClick={()=>deleteProduct(product)}><Trash2 size={17}/></button>}
            {isEdit ? (
              <button
                type="button"
                className={buttonClass}
                onClick={() =>
                  navigate(`/products/${product.id}`+branchSuffix)
                }
              >
                {t('actions.details')}
              </button>
            ) : canManage && !readOnly ? (
              <button
                type="button"
                onClick={() =>
                  navigate(`/products/${product.id}/edit`+branchSuffix)
                }
                className="inline-flex min-h-10 items-center gap-2 rounded-app-sm bg-brand px-4 text-sm font-semibold text-on-brand focus-visible:outline-2 focus-visible:outline-brand"
              >
                <Pencil size={15} />
                {t('actions.edit')}
              </button>
            ) : null}
          </div>
        )}
      </header>

      <div
        role="status"
        aria-live="polite"
        className="min-h-5 text-xs font-medium text-emerald-600 dark:text-emerald-300"
      >
        {notice ? t(notice) : ''}
      </div>

      {purchaseNotice&&<p role="status" className="text-sm font-medium text-emerald-600">{tr('خرید و افزایش موجودی ثبت شد','پېرود او د زېرمې زیاتوالی ثبت شو','Purchase and stock replenishment posted')} · <bdi>{purchaseNotice}</bdi></p>}
      {deleteTarget && canManage && deleteTarget.id === productId && <ProductDeleteDialog key={`${identityKey}:${deleteTarget.id}:${deleteTarget.version}`} product={deleteTarget}
        onClose={() => setDeleteTarget(null)} onDeleted={() => { setDeleteTarget(null); navigate('/products', { replace: true }) }} />}
      {details.error && product && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-app-sm border border-line bg-surface p-3 text-xs text-danger"
        >
          <span>{t(details.error)}</span>

          <button
            type="button"
            className={buttonClass}
            onClick={details.refresh}
          >
            {t('actions.retry')}
          </button>
        </div>
      )}

      {priceOpen&&branch&&product&&canPrice&&<ProductPriceBatchDialog key={branch.id+':'+product.id} identity={identityKey} entityId={branch.legalEntityId} products={[product]} onClose={()=>setPriceOpen(false)} onChanged={changed}/>}
      {stockOpen&&branch&&product&&<ProductStockActionDialog key={branch.id+':'+product.id} identity={identityKey} workspace={workspace} branch={branch} product={product} initialWarehouseId={requestedWarehouseId} onClose={()=>setStockOpen(false)} onChanged={changed}/>}
      {isCreate ? (
        <ProductForm
          key={`${identityKey}:new:${branch?.id ?? 'none'}`}
          product={null}
          openingScope={branch ? { legalEntityId: branch.legalEntityId, branchId: branch.id } : null}
          initialWarehouseId={requestedWarehouseId}
          canPrice={canPrice}
          canOpenStock={branchCan('warehouses.view') && branchCan('inventory.counts.manage')}
          identityKey={identityKey}
          canManage={canManage}
          onSaved={saved}
          onCancel={cancel}
        />
      ) : product && (
        <>
          <nav
            aria-label={t('productInformation')}
            className="mb-panel flex flex-wrap items-center justify-between gap-2 p-1.5"
          >
            <div className="flex flex-wrap gap-1">
              {options.map(({ id, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={selected === id}
                  onClick={() => {
                    setTab(id)
                    setNotice(null)
                  }}
                  className={`inline-flex min-h-10 items-center gap-2 rounded-app-sm px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-brand ${
                    selected === id
                      ? 'bg-brand-soft text-brand'
                      : 'text-content-secondary hover:bg-surface-secondary'
                  }`}
                >
                  <Icon size={16} aria-hidden="true" />

                  {t(`sections.${id}`)}

                  {id === 'media' && product.mediaCount > 0 && (
                    <span className="tabular-nums text-content-secondary">
                      {product.mediaCount}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <button
              type="button"
              className={buttonClass}
              aria-expanded={advanced}
              onClick={() => {
                if (
                  advanced &&
                  [
                    ...attributeSections,
                    ...legacySections
                  ].some((section) => section.id === tab)
                ) {
                  setTab('general')
                }

                setAdvanced((value) => !value)
              }}
            >
              <SlidersHorizontal
                size={15}
                aria-hidden="true"
              />

              {t('simpleForm.advanced')}
            </button>
          </nav>

          <div
            key={`${identityKey}:${product.id}:${selected}`}
            className="min-w-0"
          >
            {renderSection(product)}
            {selected==='general'&&<div className="mt-3 space-y-3">
              {!isEdit&&branch&&permission('pricing.view')&&<section className="mb-panel flex flex-wrap items-center gap-2 p-3">
                <Link className={buttonClass} to={'/products/prices?'+new URLSearchParams({branchId:branch.id,search:product.code})}><Tags size={16}/>{t('center.prices')}</Link>
                {canPrice&&!product.hasVariants&&!readOnly&&product.status==='ACTIVE'&&<button type="button" className={buttonClass} aria-expanded={priceOpen} onClick={()=>{setStockOpen(false);setPriceOpen(v=>!v)}}>{t('center.newPrice')}</button>}
                <Link className={buttonClass} to="/products/price-lists">{t('center.priceLists')}</Link>
              </section>}
              {!isEdit&&product.trackInventory&&<ProductMinimumField key={product.id+':'+product.version} identity={identityKey} product={product} canManage={canManage&&!readOnly&&!details.refreshing&&!details.error} onSaved={saved}/>}
              {!isEdit&&branch&&branchCan('inventory.movements.view')&&branchCan('warehouses.view')&&<section className="mb-panel space-y-2 p-3"><button type="button" className={buttonClass} aria-expanded={historyOpen} onClick={()=>setHistoryOpen(v=>!v)}>{t('center.history')}</button>{historyOpen&&<ProductCenterHistory key={branch.id} identity={identityKey} productId={product.id} scope={{legalEntityId:branch.legalEntityId,branchId:branch.id}}/>}</section>}
            </div>}
          </div>
        </>
      )}
    </div>
  )
}

function ProductMinimumField({identity,product,canManage,onSaved}:{identity:string;product:ProductRecord;canManage:boolean;onSaved:(product:ProductRecord)=>void}) {
  const {t}=useTranslation('products')
  const initial=product.minimumStock?inventoryFormatScaled(product.minimumStock.amount,product.minimumStock.scale):''
  const [value,setValue]=useState(initial)
  const mutation=useProductMutation()
  return <section className="mb-panel space-y-2 p-3"><h3 className="text-sm font-semibold">{t('center.minimum')}</h3>
    {canManage?<form className="flex flex-wrap items-center gap-2" onSubmit={e=>{e.preventDefault();void mutation.execute(()=>setProductMinimum(identity,{productId:product.id,version:product.version,minimum:value.trim()||null})).then(onSaved).catch(()=>{})}}>
      <input className="min-h-10 rounded-app-sm border border-line bg-field px-3" aria-label={t('center.minimum')} inputMode="decimal" maxLength={48} placeholder={t('center.branchMinimum')} value={value} disabled={mutation.saving} onChange={e=>setValue(e.target.value)}/>
      <button className={buttonClass} type="submit" disabled={mutation.saving||value===initial}>{t('actions.save')}</button>
    </form>:<p className="text-sm">{initial||t('center.branchMinimum')}</p>}
    {mutation.error&&<p role="alert" className="text-sm text-danger">{t(mutation.error)}</p>}
  </section>
}

export default function ProductEditorPage(): React.JSX.Element {
  return (
    <WorkspaceLayout
      requiredPermission={{
        code: PRODUCT_UI_PERMISSIONS.VIEW,
        scope: 'TENANT'
      }}
    >
      {({ auth, workspace }) => (
        <ProductEditorContent
          key={`${auth.identity.tenantId}:${auth.identity.userId}`}
          auth={auth}
          workspace={workspace}
        />
      )}
    </WorkspaceLayout>
  )
}
