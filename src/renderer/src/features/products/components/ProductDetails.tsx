// src/renderer/src/features/products/components/ProductDetails.tsx

import type { ReactNode } from 'react'

import {
  Check,
  X,
  Package,
  ShoppingCart,
  Truck,
  RotateCcw
} from 'lucide-react'

import { useTranslation } from 'react-i18next'

import type {
  ProductRecord
} from '../../../../../shared/contracts/products'

import { productUnitLabel, type ProductUnitPresentation } from '../product-presentation'

export type ProductDetailsRecord = Pick<ProductRecord,'name'|'code'|'kind'|'status'|'trackInventory'|'isSellable'|'isPurchasable'|'hasVariants'> & ProductUnitPresentation & {category:{name:string}|null;variantCount?:number} & Partial<Pick<ProductRecord,'shortName'|'description'|'internalNotes'|'manufacturerName'|'manufacturerProductCode'|'modelName'|'countryOfOriginCode'|'trackLots'|'trackSerialNumbers'|'requiresExpiryDate'|'isReturnable'>>

export interface ProductDetailsProps {
  product: ProductDetailsRecord
  className?: string
}

function Field({
  label,
  children
}: {
  label: string
  children: ReactNode
}): React.JSX.Element {
  return (
    <div className="min-w-0">
      <dt className="mb-1.5 text-xs text-content-secondary">
        {label}
      </dt>

      <dd className="break-words text-sm font-medium text-content">
        {children ?? '—'}
      </dd>
    </div>
  )
}

export default function ProductDetails({
  product,
  className = ''
}: ProductDetailsProps): React.JSX.Element {
  const { t, i18n } = useTranslation('products')

  const capabilities = [
    { key: 'isSellable', icon: ShoppingCart },
    { key: 'isPurchasable', icon: Truck },
    { key: 'trackInventory', icon: Package },
    { key: 'isReturnable', icon: RotateCcw }
  ] as const

  const tracking = [
    'trackLots',
    'trackSerialNumbers',
    'requiresExpiryDate'
  ] as const

  const additional = Boolean(
    product.internalNotes ||
    product.manufacturerName ||
    product.manufacturerProductCode ||
    product.countryOfOriginCode ||
    product.shortName ||
    tracking.some((key) => product[key])
  )

  return (
    <div className={`space-y-3 ${className}`}>
      {product.status !== 'ACTIVE' && <p role="note" className="rounded-app-md border border-line bg-surface p-3 text-sm text-content-secondary">{t('messages.legacyUnavailable')}</p>}
      <section className="mb-pro-surface min-w-0 mb-panel rounded-app-lg border border-line bg-surface p-3 sm:p-3">
        <h2 className="mb-5 text-base font-semibold text-content">
          {t('productInformation')}
        </h2>

        <dl className="grid gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">
          <Field label={t('fields.name')}>
            {product.name}
          </Field>

          <Field label={t('fields.code')}>
            <bdi>{product.code}</bdi>
          </Field>

          <Field label={t('fields.baseUnit')}>
            {productUnitLabel(product, i18n.language)}
          </Field>

          <Field label={t('fields.category')}>
            {product.category?.name}
          </Field>

          <Field label={t('fields.kind')}>
            {t(`kinds.${product.kind}`)}
          </Field>

          {product.modelName && (
            <Field label={t('fields.modelName')}>
              {product.modelName}
            </Field>
          )}

          {product.hasVariants && (
            <Field label={t('sections.variants')}>
              {product.variantCount ?? '—'}
            </Field>
          )}
        </dl>

        {product.description && (
          <div className="mt-3 border-t border-line pt-3">
            <h3 className="mb-2 text-xs font-semibold text-content-secondary">
              {t('fields.description')}
            </h3>

            <p className="whitespace-pre-wrap break-words text-sm leading-6 text-content">
              {product.description}
            </p>
          </div>
        )}
      </section>

      <section className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {capabilities.filter(({key}) => typeof product[key] === 'boolean').map(({ key, icon: Icon }) => (
          <div
            key={key}
            className="flex min-h-14 items-center gap-3 rounded-app-md border border-line bg-surface px-4 py-3"
          >
            <Icon
              size={18}
              className="shrink-0 text-content-secondary"
              aria-hidden="true"
            />

            <span className="flex-1 text-xs font-medium text-content">
              {t(`fields.${key}`)}
            </span>

            <span
              aria-label={`${t(`fields.${key}`)}: ${product[key] ? '✓' : '✕'}`}
              className={
                product[key]
                  ? 'text-emerald-600 dark:text-emerald-300'
                  : 'text-content-muted'
              }
            >
              {product[key] ? (
                <Check size={17} aria-hidden="true" />
              ) : (
                <X size={17} aria-hidden="true" />
              )}
            </span>
          </div>
        ))}
      </section>

      {additional && (
        <details className="rounded-app-md border border-line bg-surface p-4">
          <summary className="cursor-pointer text-sm font-semibold text-content">
            {t('simpleForm.advanced')}
          </summary>

          <dl className="mt-3 grid gap-3 sm:grid-cols-2">
            {product.shortName && (
              <Field label={t('fields.shortName')}>
                {product.shortName}
              </Field>
            )}

            {product.manufacturerName && (
              <Field label={t('fields.manufacturerName')}>
                {product.manufacturerName}
              </Field>
            )}

            {product.manufacturerProductCode && (
              <Field label={t('fields.manufacturerProductCode')}>
                {product.manufacturerProductCode}
              </Field>
            )}

            {product.countryOfOriginCode && (
              <Field label={t('fields.countryOfOriginCode')}>
                {product.countryOfOriginCode}
              </Field>
            )}

            {tracking
              .filter((key) => product[key])
              .map((key) => (
                <Field
                  key={key}
                  label={t(`fields.${key}`)}
                >
                  ✓
                </Field>
              ))}
          </dl>

          {product.internalNotes && (
            <div className="mt-3 border-t border-line pt-3">
              <h3 className="mb-2 text-xs font-semibold text-content-secondary">
                {t('fields.internalNotes')}
              </h3>

              <p className="whitespace-pre-wrap break-words text-sm leading-6 text-content">
                {product.internalNotes}
              </p>
            </div>
          )}
        </details>
      )}
    </div>
  )
}
