// src/renderer/src/features/products/components/ProductStatusActions.tsx

import {
  Archive,
  CheckCircle2,
  CirclePause,
  CircleStop,
  RotateCcw
} from 'lucide-react'

import { useTranslation } from 'react-i18next'

import type {
  ProductRecord,
  ProductStatus
} from '../../../../../shared/contracts/products'

import {
  productsApi,
  useProductMutation
} from '../hooks/useProducts'

export interface ProductStatusActionsProps {
  product: ProductRecord
  canManage: boolean
  onChanged: (product: ProductRecord) => void
  className?: string
}

const transitions: Record<
  ProductStatus,
  readonly ProductStatus[]
> = {
  DRAFT: ['ACTIVE', 'ARCHIVED'],
  ACTIVE: ['SUSPENDED', 'DISCONTINUED'],
  SUSPENDED: ['ACTIVE', 'DISCONTINUED'],
  DISCONTINUED: ['ACTIVE', 'ARCHIVED'],
  ARCHIVED: []
}

function getStatusIcon(
  status: ProductStatus
): typeof CheckCircle2 {
  switch (status) {
    case 'ACTIVE':
      return CheckCircle2

    case 'SUSPENDED':
      return CirclePause

    case 'DISCONTINUED':
      return CircleStop

    case 'ARCHIVED':
      return Archive

    case 'DRAFT':
      return RotateCcw
  }
}

function getActionKey(
  status: ProductStatus
): string {
  switch (status) {
    case 'ACTIVE':
      return 'actions.activate'

    case 'SUSPENDED':
      return 'actions.suspend'

    case 'DISCONTINUED':
      return 'actions.discontinue'

    case 'ARCHIVED':
      return 'actions.archive'

    case 'DRAFT':
      return 'statuses.DRAFT'
  }
}

export default function ProductStatusActions({
  product,
  canManage,
  onChanged,
  className = ''
}: ProductStatusActionsProps): React.JSX.Element {
  const { t } = useTranslation('products')

  const mutation = useProductMutation()

  const readOnly =
    !canManage ||
    product.isSystemProtected ||
    product.status === 'ARCHIVED'

  const available =
    readOnly
      ? []
      : transitions[product.status]

  const emptyVariantDraft =
    product.status === 'DRAFT' &&
    product.hasVariants &&
    product.variantCount === 0

  const needsBaseUnit =
    product.baseUnitId === null &&
    (
      product.kind === 'STOCK_ITEM' ||
      product.trackInventory ||
      product.isSellable ||
      product.isPurchasable
    )

  const changeStatus = async (
    status: ProductStatus
  ): Promise<void> => {
    if (
      readOnly ||
      mutation.saving ||
      !available.includes(status)
    ) {
      return
    }

    const action = t(
      getActionKey(status)
    )

    const confirmation =
      status === 'ACTIVE' && emptyVariantDraft
        ? [
            action,
            `${t('fields.hasVariants')}: ${t('simpleForm.none')}`,
            t('messages.confirmation')
          ].join('\n')
        : `${action}\n${t('messages.confirmation')}`

    if (!window.confirm(confirmation)) {
      return
    }

    try {
      const updated = await mutation.execute(
        () => productsApi.changeStatus({
          productId: product.id,
          version: product.version,
          status
        })
      )

      onChanged(updated)
    } catch {
      return
    }
  }

  const statusClass =
    product.status === 'ACTIVE'
      ? 'text-emerald-600'
      : product.status === 'DRAFT'
        ? 'text-amber-600'
        : product.status === 'ARCHIVED'
          ? 'text-content-muted'
          : 'text-content'

  const StatusIcon =
    getStatusIcon(product.status)

  return (
    <section
      className={`rounded-2xl border border-line bg-surface p-4 sm:p-5 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-content-secondary">
            {t('fields.status')}
          </p>

          <div
            className={`mt-2 flex items-center gap-2 text-sm font-bold ${statusClass}`}
          >
            <StatusIcon
              size={18}
              aria-hidden="true"
            />

            {t(`statuses.${product.status}`)}
          </div>
        </div>

        {available.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {available.map((status) => {
              const Icon = getStatusIcon(status)

              return (
                <button
                  key={status}
                  type="button"
                  disabled={
                    mutation.saving ||
                    (
                      status === 'ACTIVE' &&
                      needsBaseUnit
                    )
                  }
                  onClick={() =>
                    void changeStatus(status)
                  }
                  className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50 ${
                    status === 'ARCHIVED'
                      ? 'border-danger/30 text-danger hover:bg-surface-secondary'
                      : status === 'ACTIVE'
                        ? 'border-transparent bg-brand px-4 text-white hover:opacity-90'
                        : 'border-line text-content hover:bg-surface-secondary'
                  }`}
                >
                  <Icon
                    size={15}
                    aria-hidden="true"
                  />

                  {t(
                    mutation.saving
                      ? 'actions.saving'
                      : getActionKey(status)
                  )}
                </button>
              )
            })}
          </div>
        )}
      </div>

      {product.status === 'DRAFT' && (
        <div className="mt-4 space-y-2">
          {needsBaseUnit && (
            <p className="text-xs leading-6 text-danger">
              {t('errors.baseUnitInvalid')}
            </p>
          )}

          {!needsBaseUnit &&
            product.hasVariants &&
            product.variantCount > 0 && (
              <p className="text-xs leading-6 text-content-secondary">
                {t('simpleForm.variantDraft')}
              </p>
            )}

          {!needsBaseUnit &&
            emptyVariantDraft && (
              <p className="text-xs leading-6 text-content-secondary">
                {t('fields.hasVariants')}
                {': '}
                {t('simpleForm.none')}
                {' · '}
                {t('actions.activate')}
              </p>
            )}
        </div>
      )}

      <div
        aria-live="polite"
        className="min-h-5"
      >
        {mutation.error && (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-line p-3 text-sm text-danger"
          >
            {t(mutation.error)}
          </p>
        )}
      </div>
    </section>
  )
}