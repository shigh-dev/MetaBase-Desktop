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

export default function ProductStatusActions({
  product,
  canManage,
  onChanged,
  className = ''
}: ProductStatusActionsProps): React.JSX.Element | null {
  const { t } = useTranslation('products')
  const mutation = useProductMutation()

  if (
    !canManage ||
    product.isSystemProtected ||
    product.status === 'ARCHIVED'
  ) {
    return null
  }

  const available = transitions[product.status]

  const changeStatus = async (
    status: ProductStatus
  ): Promise<void> => {
    if (mutation.saving) return

    if (!window.confirm(t('messages.confirmation'))) {
      return
    }

    try {
      const updated = await mutation.execute(() =>
        productsApi.changeStatus({
          productId: product.id,
          version: product.version,
          status
        })
      )

      onChanged(updated)
    } catch {
      // The mutation hook exposes the backend error.
    }
  }

  return (
    <section
      className={`rounded-2xl border border-line bg-surface p-4 sm:p-5 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-content-secondary">
            {t('fields.status')}
          </p>

          <p className="mt-1 text-sm font-bold text-content">
            {t(`statuses.${product.status}`)}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {available.map((status) => {
            const Icon = getStatusIcon(status)

            return (
              <button
                key={status}
                type="button"
                disabled={mutation.saving}
                onClick={() => void changeStatus(status)}
                className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50 ${
                  status === 'ARCHIVED'
                    ? 'border-danger/30 text-danger hover:bg-surface-secondary'
                    : status === 'ACTIVE'
                      ? 'border-transparent bg-brand px-4 text-white hover:opacity-90'
                      : 'border-line text-content hover:bg-surface-secondary'
                }`}
              >
                <Icon size={15} aria-hidden="true" />
                {t(`statuses.${status}`)}
              </button>
            )
          })}
        </div>
      </div>

      {mutation.error && (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-line p-3 text-sm text-danger"
        >
          {t(mutation.error)}
        </p>
      )}

      {product.status === 'DRAFT' && (
        <p className="mt-4 text-xs leading-6 text-content-secondary">
          {t('errors.requiredFields')}
          {' '}
          {t('errors.baseConfigurationRequired')}
        </p>
      )}
    </section>
  )
}