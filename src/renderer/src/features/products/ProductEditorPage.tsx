// src/renderer/src/features/products/ProductEditorPage.tsx

import {
  useEffect,
  useState
} from 'react'

import {
  useLocation,
  useNavigate,
  useParams
} from 'react-router'

import {
  ArrowLeft,
  ArrowLeftRight,
  Barcode,
  FileText,
  Images,
  Layers,
  ListChecks,
  Package,
  Pencil,
  Ruler,
  SlidersHorizontal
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
  ProductRecord
} from '../../../../shared/contracts/products'

import {
  isProductId
} from '../../../../shared/contracts/products'

import {
  hasNavigationPermission
} from '../../app/navigation/registry'

import {
  useSettings
} from '../settings/SettingsProvider'

import WorkspaceLayout from '../workspace/WorkspaceLayout'

import {
  useProductDetails
} from './hooks/useProducts'

import ProductDetails from './components/ProductDetails'
import ProductStatusActions from './components/ProductStatusActions'
import ProductForm from './components/ProductForm'
import ProductVariantManager from './components/ProductVariantManager'
import ProductBarcodeManager from './components/ProductBarcodeManager'
import ProductAttributeManager from './components/ProductAttributeManager'
import ProductAttributeValueEditor from './components/ProductAttributeValueEditor'
import ProductUnitManager from './components/ProductUnitManager'
import ProductConversionManager from './components/ProductConversionManager'
import ProductMediaManager from './components/ProductMediaManager'

import {
  PRODUCT_UI_PERMISSIONS
} from './navigation'

import {
  ensureProductsTranslations
} from './routes'

type ProductSection =
  | 'general'
  | 'variants'
  | 'barcodes'
  | 'attributes'
  | 'attributeValues'
  | 'units'
  | 'conversions'
  | 'media'

interface ProductEditorContentProps {
  auth: AuthLoginResult
  workspace: WorkspaceContextResult
}

const sections = [
  {
    id: 'general',
    icon: FileText
  },
  {
    id: 'variants',
    icon: Layers
  },
  {
    id: 'barcodes',
    icon: Barcode
  },
  {
    id: 'attributes',
    icon: ListChecks
  },
  {
    id: 'attributeValues',
    icon: SlidersHorizontal
  },
  {
    id: 'units',
    icon: Ruler
  },
  {
    id: 'conversions',
    icon: ArrowLeftRight
  },
  {
    id: 'media',
    icon: Images
  }
] as const

function ProductEditorContent({
  auth,
  workspace
}: ProductEditorContentProps): React.JSX.Element {
  const { t, i18n } = useTranslation('products')

  const navigate = useNavigate()
  const location = useLocation()
  const params = useParams<{ productId?: string }>()

  const { snapshot } = useSettings()

  const identityKey =
    `${auth.identity.tenantId}:${auth.identity.userId}`

  const isCreate = location.pathname === '/products/new'

  const isEdit =
    !isCreate &&
    location.pathname.endsWith('/edit')

  const requestedProductId =
    isCreate
      ? null
      : params.productId ?? null

  const validProductId =
    requestedProductId !== null &&
    isProductId(requestedProductId)

  const productId =
    validProductId
      ? requestedProductId
      : null

  const details = useProductDetails(
    productId,
    identityKey
  )

  const [activeTab, setActiveTab] =
    useState<ProductSection>('general')

  const [noticeKey, setNoticeKey] =
    useState<string | null>(null)

  const permission = (
    code: string
  ): boolean =>
    hasNavigationPermission(workspace, {
      code,
      scope: 'TENANT'
    })

  const canManageProducts =
    permission(PRODUCT_UI_PERMISSIONS.MANAGE)

  const canManageVariants =
    permission(PRODUCT_UI_PERMISSIONS.VARIANTS_MANAGE)

  const canManageBarcodes =
    permission(PRODUCT_UI_PERMISSIONS.BARCODES_MANAGE)

  const canManageAttributes =
    permission(PRODUCT_UI_PERMISSIONS.ATTRIBUTES_MANAGE)

  const canManageUnits =
    permission(PRODUCT_UI_PERMISSIONS.UNITS_MANAGE)

  const canManageMedia =
    permission(PRODUCT_UI_PERMISSIONS.MEDIA_MANAGE)

  const canEdit =
    isEdit && canManageProducts

  const readOnlyProduct =
    details.product?.isSystemProtected === true ||
    details.product?.status === 'ARCHIVED'

  const configuredPageSize =
    snapshot?.preferences.defaultPageSize ?? 25

  const pageSize = Math.max(
    1,
    Math.min(
      100,
      Math.trunc(configuredPageSize)
    )
  )

  const rtl =
    !i18n.language.startsWith('en')

  const handleSaved = (
    saved: ProductRecord
  ): void => {
    if (isCreate) {
      navigate(
        `/products/${saved.id}/edit`,
        { replace: true }
      )

      return
    }

    setNoticeKey('messages.saved')
    details.refresh()
  }

  const handleCancel = (): void => {
    if (isCreate || productId === null) {
      navigate('/products')
    } else {
      navigate(`/products/${productId}`)
    }
  }

  const handleChildChanged = (): void => {
    details.refresh()
    setNoticeKey(null)
  }

  const handleStatusChanged = (
    _updated: ProductRecord
  ): void => {
    details.refresh()
    setNoticeKey('messages.statusChanged')
  }

  const renderSection = (
    product: ProductRecord
  ): React.JSX.Element => {
    const managerKey =
      `${identityKey}:${product.id}`

    const editable =
      isEdit && !readOnlyProduct

    switch (activeTab) {
      case 'general':
        return canEdit && !readOnlyProduct ? (
          <ProductForm
            key={`${managerKey}:form:${product.version}`}
            product={product}
            identityKey={identityKey}
            canManage={canManageProducts}
            onSaved={handleSaved}
            onCancel={handleCancel}
          />
        ) : (
          <ProductDetails product={product} />
        )

      case 'variants':
        return (
          <ProductVariantManager
            key={`${managerKey}:variants`}
            product={product}
            identityKey={identityKey}
            canManage={editable && canManageVariants}
            pageSize={pageSize}
            onChanged={handleChildChanged}
          />
        )

      case 'barcodes':
        return (
          <ProductBarcodeManager
            key={`${managerKey}:barcodes`}
            product={product}
            identityKey={identityKey}
            canManage={editable && canManageBarcodes}
            pageSize={pageSize}
            onChanged={handleChildChanged}
          />
        )

      case 'attributes':
        return (
          <ProductAttributeManager
            key={`${managerKey}:attributes`}
            identityKey={identityKey}
            canManage={editable && canManageAttributes}
            pageSize={pageSize}
            onChanged={handleChildChanged}
          />
        )

      case 'attributeValues':
        return (
          <ProductAttributeValueEditor
            key={`${managerKey}:attribute-values`}
            product={product}
            identityKey={identityKey}
            canManage={editable && canManageAttributes}
            pageSize={pageSize}
            onChanged={handleChildChanged}
          />
        )

      case 'units':
        return (
          <ProductUnitManager
            key={`${managerKey}:units`}
            product={product}
            identityKey={identityKey}
            canManage={editable && canManageUnits}
            pageSize={pageSize}
            onChanged={handleChildChanged}
          />
        )

      case 'conversions':
        return (
          <ProductConversionManager
            key={`${managerKey}:conversions`}
            product={product}
            identityKey={identityKey}
            canManage={editable && canManageUnits}
            pageSize={pageSize}
            onChanged={handleChildChanged}
          />
        )

      case 'media':
        return (
          <ProductMediaManager
            key={`${managerKey}:media`}
            product={product}
            identityKey={identityKey}
            canManage={editable && canManageMedia}
            pageSize={Math.min(pageSize, 24)}
            onChanged={handleChildChanged}
          />
        )
    }
  }

  if (!isCreate && !validProductId) {
    return (
      <div className="space-y-5">
        <p
          role="alert"
          className="rounded-xl border border-line bg-surface p-5 text-sm text-danger"
        >
          {t('errors.notFound')}
        </p>

        <button
          type="button"
          onClick={() => navigate('/products')}
          className="min-h-10 rounded-xl border border-line px-4 text-sm text-content"
        >
          {t('actions.back')}
        </button>
      </div>
    )
  }

  if (isCreate && !canManageProducts) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-line bg-surface p-6 text-sm text-danger"
      >
        {t('messages.noPermission')}
      </div>
    )
  }

  if (!isCreate && details.loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex flex-col items-center gap-4 rounded-2xl border border-line bg-surface px-6 py-16"
      >
        <div className="size-8 animate-spin rounded-full border-2 border-line border-t-brand" />

        <p className="text-sm text-content-secondary">
          {t('table.loading')}
        </p>
      </div>
    )
  }

  if (!isCreate && (details.error || !details.product)) {
    return (
      <div className="space-y-5 rounded-2xl border border-line bg-surface p-6">
        <p
          role="alert"
          className="text-sm text-danger"
        >
          {t(details.error ?? 'errors.notFound')}
        </p>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={details.refresh}
            className="min-h-10 rounded-xl border border-line px-4 text-sm text-content"
          >
            {t('actions.retry')}
          </button>

          <button
            type="button"
            onClick={() => navigate('/products')}
            className="min-h-10 rounded-xl border border-line px-4 text-sm text-content"
          >
            {t('actions.back')}
          </button>
        </div>
      </div>
    )
  }

  const product = details.product

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-4">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <Package
              size={23}
              aria-hidden="true"
            />
          </div>

          <div className="min-w-0">
            <h1 className="break-words text-2xl font-bold tracking-tight text-content">
              {isCreate
                ? t('newProduct')
                : isEdit
                  ? t('editProduct')
                  : t('productDetails')}
            </h1>

            <p className="mt-2 break-words text-sm text-content-secondary">
              {product
                ? `${product.name} · ${product.code}`
                : t('subtitle')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/products')}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line px-4 text-xs font-semibold text-content hover:bg-surface-secondary"
          >
            <ArrowLeft
              size={16}
              className={rtl ? 'rotate-180' : ''}
              aria-hidden="true"
            />

            {t('actions.back')}
          </button>

          {product && (
            <>
              {!isEdit &&
                canManageProducts &&
                !readOnlyProduct && (
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/products/${product.id}/edit`)
                  }
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-brand px-4 text-xs font-semibold text-white"
                >
                  <Pencil
                    size={16}
                    aria-hidden="true"
                  />

                  {t('actions.edit')}
                </button>
              )}

              {isEdit && (
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/products/${product.id}`)
                  }
                  className="min-h-10 rounded-xl border border-line px-4 text-xs font-semibold text-content"
                >
                  {t('actions.details')}
                </button>
              )}
            </>
          )}
        </div>
      </header>

      {noticeKey && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-line bg-surface px-4 py-3 text-sm font-medium text-content"
        >
          {t(noticeKey)}
        </div>
      )}

      {isCreate ? (
        <ProductForm
          key={`${identityKey}:new`}
          product={null}
          identityKey={identityKey}
          canManage={canManageProducts}
          onSaved={handleSaved}
          onCancel={handleCancel}
        />
      ) : product ? (
        <>
          <ProductStatusActions
            product={product}
            canManage={canManageProducts}
            onChanged={handleStatusChanged}
          />

          <nav
            aria-label={t('productInformation')}
            className="overflow-x-auto rounded-2xl border border-line bg-surface p-2"
          >
            <div
              role="tablist"
              aria-label={t('productInformation')}
              className="flex min-w-max flex-wrap gap-1"
            >
              {sections.map((section) => {
                const Icon = section.icon
                const active = activeTab === section.id

                return (
                  <button
                    key={section.id}
                    id={`${product.id}-tab-${section.id}`}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-controls={`${product.id}-panel-${section.id}`}
                    onClick={() => {
                      setActiveTab(section.id)
                      setNoticeKey(null)
                    }}
                    className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand ${
                      active
                        ? 'bg-brand-soft text-brand'
                        : 'text-content-secondary hover:bg-surface-secondary'
                    }`}
                  >
                    <Icon
                      size={16}
                      aria-hidden="true"
                    />

                    {t(`sections.${section.id}`)}
                  </button>
                )
              })}
            </div>
          </nav>

          <div
            key={`${identityKey}:${product.id}:${activeTab}`}
            id={`${product.id}-panel-${activeTab}`}
            role="tabpanel"
            aria-labelledby={`${product.id}-tab-${activeTab}`}
            tabIndex={0}
            className="min-w-0 outline-none"
          >
            {renderSection(product)}
          </div>
        </>
      ) : null}
    </div>
  )
}

export default function ProductEditorPage():
  React.JSX.Element | null {
  const [translationsReady, setTranslationsReady] =
    useState(false)

  const location = useLocation()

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
        <ProductEditorContent
          key={
            `${auth.identity.tenantId}:` +
            `${auth.identity.userId}:` +
            location.pathname
          }
          auth={auth}
          workspace={workspace}
        />
      )}
    </WorkspaceLayout>
  )
}