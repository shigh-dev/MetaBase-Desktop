// src/renderer/src/features/products/components/ProductDetails.tsx

import {
  Barcode,
  Boxes,
  CalendarDays,
  Factory,
  Layers,
  Package,
  Ruler,
  Tags
} from 'lucide-react'

import type { ReactNode } from 'react'

import { useTranslation } from 'react-i18next'

import type {
  ProductRecord
} from '../../../../../shared/contracts/products'

export interface ProductDetailsProps {
  product: ProductRecord
  className?: string
}

const sectionClass =
  'rounded-2xl border border-line bg-surface p-5 sm:p-6'

function formatDate(
  value: string | null,
  language: string
): string {
  if (!value) return '—'

  const date = new Date(value)

  if (!Number.isFinite(date.getTime())) {
    return '—'
  }

  const locale = language.startsWith('ps')
    ? 'ps-AF'
    : language.startsWith('en')
      ? 'en-US'
      : 'fa-AF'

  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short'
    }).format(date)
  } catch {
    return date.toISOString()
  }
}

function DetailField({
  label,
  children
}: {
  label: string
  children: ReactNode
}): React.JSX.Element {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-xs font-medium text-content-secondary">
        {label}
      </dt>

      <dd className="break-words text-sm font-semibold text-content">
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

  const flags = [
    'hasVariants',
    'isSellable',
    'isPurchasable',
    'isReturnable',
    'trackInventory',
    'trackLots',
    'trackSerialNumbers',
    'requiresExpiryDate',
    'allowFractionalQuantity',
    'isFeatured'
  ] as const

  const statistics = [
    {
      label: t('sections.variants'),
      value: product.variantCount,
      icon: Layers
    },
    {
      label: t('sections.barcodes'),
      value: product.barcodeCount,
      icon: Barcode
    },
    {
      label: t('sections.media'),
      value: product.mediaCount,
      icon: Boxes
    }
  ]

  return (
    <div className={`space-y-5 ${className}`}>
      <section className={sectionClass}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-4">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
              <Package
                size={24}
                aria-hidden="true"
              />
            </div>

            <div className="min-w-0">
              <h2 className="break-words text-xl font-bold text-content">
                {product.name}
              </h2>

              <code
                dir="ltr"
                className="mt-2 block text-start text-sm text-content-secondary"
              >
                {product.code}
              </code>

              {product.shortName && (
                <p className="mt-2 text-sm text-content-secondary">
                  {product.shortName}
                </p>
              )}
            </div>
          </div>

          <span className="rounded-xl border border-line bg-surface-secondary px-3 py-2 text-xs font-semibold text-content">
            {t(`statuses.${product.status}`)}
          </span>
        </div>

        {product.description && (
          <p className="mt-5 whitespace-pre-wrap text-sm leading-7 text-content-secondary">
            {product.description}
          </p>
        )}

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {statistics.map((item) => {
            const Icon = item.icon

            return (
              <div
                key={item.label}
                className="flex items-center gap-3 rounded-xl border border-line bg-surface-secondary p-4"
              >
                <Icon
                  size={20}
                  className="text-content-secondary"
                  aria-hidden="true"
                />

                <div>
                  <p className="text-xs text-content-secondary">
                    {item.label}
                  </p>

                  <p className="mt-1 text-lg font-bold tabular-nums text-content">
                    {item.value}
                  </p>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <section className={sectionClass}>
          <h3 className="mb-5 flex items-center gap-2 text-base font-bold text-content">
            <Tags size={19} aria-hidden="true" />
            {t('foundations')}
          </h3>

          <dl className="grid gap-5 sm:grid-cols-2">
            <DetailField label={t('fields.kind')}>
              {t(`kinds.${product.kind}`)}
            </DetailField>

            <DetailField label={t('fields.status')}>
              {t(`statuses.${product.status}`)}
            </DetailField>

            <DetailField label={t('fields.category')}>
              {product.category?.name ?? '—'}
            </DetailField>

            <DetailField label={t('fields.brand')}>
              {product.brand?.name ?? '—'}
            </DetailField>

            <DetailField label={t('fields.baseUnit')}>
              {product.baseUnit
                ? `${product.baseUnit.name}${
                    product.baseUnit.symbol
                      ? ` (${product.baseUnit.symbol})`
                      : ''
                  }`
                : '—'}
            </DetailField>

            <DetailField label={t('fields.defaultLocale')}>
              {product.defaultLocale}
            </DetailField>
          </dl>
        </section>

        <section className={sectionClass}>
          <h3 className="mb-5 flex items-center gap-2 text-base font-bold text-content">
            <Factory size={19} aria-hidden="true" />
            {t('fields.manufacturerName')}
          </h3>

          <dl className="grid gap-5 sm:grid-cols-2">
            <DetailField label={t('fields.manufacturerName')}>
              {product.manufacturerName ?? '—'}
            </DetailField>

            <DetailField label={t('fields.manufacturerProductCode')}>
              {product.manufacturerProductCode ?? '—'}
            </DetailField>

            <DetailField label={t('fields.modelName')}>
              {product.modelName ?? '—'}
            </DetailField>

            <DetailField label={t('fields.countryOfOriginCode')}>
              {product.countryOfOriginCode ?? '—'}
            </DetailField>
          </dl>
        </section>
      </div>

      <section className={sectionClass}>
        <h3 className="mb-5 flex items-center gap-2 text-base font-bold text-content">
          <Ruler size={19} aria-hidden="true" />
          {t('productInformation')}
        </h3>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {flags.map((flag) => (
            <div
              key={flag}
              className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-line px-4 py-3"
            >
              <span className="text-xs font-medium text-content-secondary">
                {t(`fields.${flag}`)}
              </span>

              <span
                className={`text-sm font-bold ${
                  product[flag]
                    ? 'text-brand'
                    : 'text-content-muted'
                }`}
              >
                {product[flag] ? '✓' : '—'}
              </span>
            </div>
          ))}
        </div>
      </section>

      {(product.tags.length > 0 ||
        product.searchKeywords ||
        product.internalNotes) && (
        <section className={sectionClass}>
          <h3 className="mb-5 text-base font-bold text-content">
            {t('fields.tags')}
          </h3>

          {product.tags.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {product.tags.map((tag, index) => (
                <span
                  key={`${tag}:${index}`}
                  className="rounded-lg border border-line bg-surface-secondary px-3 py-1.5 text-xs text-content"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          {product.searchKeywords && (
            <p className="mt-4 text-sm leading-7 text-content-secondary">
              <strong>{t('fields.searchKeywords')}: </strong>
              {product.searchKeywords}
            </p>
          )}

          {product.internalNotes && (
            <div className="mt-4 rounded-xl bg-surface-secondary p-4">
              <p className="mb-2 text-xs font-semibold text-content-secondary">
                {t('fields.internalNotes')}
              </p>

              <p className="whitespace-pre-wrap text-sm leading-7 text-content">
                {product.internalNotes}
              </p>
            </div>
          )}
        </section>
      )}

      <section className={sectionClass}>
        <h3 className="mb-5 flex items-center gap-2 text-base font-bold text-content">
          <CalendarDays size={19} aria-hidden="true" />
          {t('sections.history')}
        </h3>

        <dl className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          <DetailField label={t('fields.createdAt')}>
            {formatDate(product.createdAt, i18n.language)}
          </DetailField>

          <DetailField label={t('fields.updatedAt')}>
            {formatDate(product.updatedAt, i18n.language)}
          </DetailField>

          <DetailField label={t('fields.version')}>
            {product.version}
          </DetailField>

          <DetailField label={t('statuses.ACTIVE')}>
            {formatDate(product.activatedAt, i18n.language)}
          </DetailField>

          <DetailField label={t('statuses.SUSPENDED')}>
            {formatDate(product.suspendedAt, i18n.language)}
          </DetailField>

          <DetailField label={t('statuses.DISCONTINUED')}>
            {formatDate(product.discontinuedAt, i18n.language)}
          </DetailField>

          {product.archivedAt && (
            <DetailField label={t('statuses.ARCHIVED')}>
              {formatDate(product.archivedAt, i18n.language)}
            </DetailField>
          )}
        </dl>
      </section>
    </div>
  )
}