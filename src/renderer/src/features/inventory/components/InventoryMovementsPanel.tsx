// src\renderer\src\features\inventory\components\InventoryMovementsPanel.tsx
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isInventoryUuid } from '../../../../../shared/contracts/inventory-validation'
import { STOCK_MOVEMENT_TYPES } from '../../../../../shared/contracts/stock-movements'
import type {
  StockMovementRecord,
  StockMovementListRequest
} from '../../../../../shared/contracts/stock-movements'
import {
  inventoryApi,
  inventoryErrorKey,
  inventoryFormatScaled,
  inventoryUiButton,
  inventoryUiControl,
  useInventoryPage
} from '../hooks/useInventoryResources'
import type { InventoryPanelProps } from '../hooks/useInventoryResources'

export interface InventoryMovementsPanelProps extends InventoryPanelProps {
  readonly onSelect?: (record: StockMovementRecord) => void
}

type MovementDetailState = {
  readonly key: string
  readonly loading: boolean
  readonly record: StockMovementRecord | null
  readonly error: string | null
}

const emptyDetail: MovementDetailState = {
  key: '',
  loading: false,
  record: null,
  error: null
}

export default function InventoryMovementsPanel({
  identityKey,
  scope,
  canView,
  revision = 0,
  onSelect
}: InventoryMovementsPanelProps): React.JSX.Element {
  const { t } = useTranslation('inventory')
  const [page, setPage] = useState(1)
  const [filter, setFilter] = useState('ALL')
  const [productId, setProductId] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<MovementDetailState>(emptyDetail)

  const scopeKey = JSON.stringify(scope)
  const validProductId = !productId.trim() || isInventoryUuid(productId.trim())

  useEffect(() => {
    setPage(1)
    setFilter('ALL')
    setProductId('')
    setSelectedId(null)
    setDetail(emptyDetail)
  }, [scopeKey, identityKey])

  const request = useMemo<StockMovementListRequest | null>(() => {
    if (!canView || !scope || !validProductId) return null
    return {
      ...scope,
      page,
      pageSize: 25,
      ...(filter !== 'ALL' ? {
        movementType: filter as StockMovementListRequest['movementType']
      } : {}),
      ...(productId.trim() ? { productId: productId.trim() } : {})
    }
  }, [scopeKey, canView, page, filter, productId, validProductId])

  const state = useInventoryPage(
    identityKey,
    request,
    inventoryApi.movements,
    (row, query) =>
      row.legalEntityId === query.legalEntityId &&
      row.branchId === query.branchId &&
      row.warehouseId === query.warehouseId &&
      (!query.productId || row.productId === query.productId),
    revision
  )

  const pages = Math.max(1, Math.ceil(state.total / 25))
  const detailKey = selectedId && scope && canView
    ? JSON.stringify([identityKey, scopeKey, selectedId, revision])
    : null

  useEffect(() => {
    if (!detailKey || !selectedId || !scope || !canView) return

    let active = true
    const movementId = selectedId
    const expectedScope = scope

    setDetail({
      key: detailKey,
      loading: true,
      record: null,
      error: null
    })

    void inventoryApi.movement(movementId).then((record) => {
      if (!active) return

      if (
        !record ||
        record.id !== movementId ||
        record.legalEntityId !== expectedScope.legalEntityId ||
        record.branchId !== expectedScope.branchId ||
        record.warehouseId !== expectedScope.warehouseId
      ) {
        throw new Error('INVALID_RESPONSE')
      }

      setDetail({
        key: detailKey,
        loading: false,
        record,
        error: null
      })
    }).catch((error: unknown) => {
      if (!active) return

      setDetail({
        key: detailKey,
        loading: false,
        record: null,
        error: inventoryErrorKey(error)
      })
    })

    return () => { active = false }
  }, [detailKey])

  const currentDetail = detailKey && detail.key === detailKey ? detail : null

  return (
    <section
      className="space-y-4 rounded-2xl border border-line bg-surface p-4"
      aria-label={t('sections.movements')}
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{t('sections.movements')}</h2>
        <button
          type="button"
          className={inventoryUiButton}
          disabled={state.loading || !canView || !scope}
          onClick={state.refresh}
        >
          {t('actions.refresh')}
        </button>
      </header>

      {!scope ? (
        <p role="status">{t('messages.selectWarehouse')}</p>
      ) : !canView ? (
        <p role="alert">{t('errors.ACCESS_DENIED')}</p>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-sm">
              {t('filters.movementType')}
              <select
                className={inventoryUiControl}
                value={filter}
                onChange={(event) => {
                  setFilter(event.target.value)
                  setPage(1)
                }}
              >
                <option value="ALL">{t('values.all')}</option>
                {STOCK_MOVEMENT_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {t(`movementTypes.${value}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              {t('fields.productId')}
              <input
                className={inventoryUiControl}
                value={productId}
                maxLength={36}
                onChange={(event) => {
                  setProductId(event.target.value)
                  setPage(1)
                }}
                dir="ltr"
                placeholder={t('placeholders.productUuid')}
              />
            </label>
          </div>

          {!validProductId && (
            <p role="alert" className="text-danger">
              {t('errors.invalidForm')}
            </p>
          )}

          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[750px] text-sm">
              <thead className="bg-surface-secondary">
                <tr>
                  <th scope="col" className="p-3 text-start">{t('fields.type')}</th>
                  <th scope="col" className="p-3 text-start">{t('fields.source')}</th>
                  <th scope="col" className="p-3 text-start">{t('fields.product')}</th>
                  <th scope="col" className="p-3 text-start">{t('fields.quantity')}</th>
                  <th scope="col" className="p-3 text-start">{t('fields.date')}</th>
                  <th scope="col" className="p-3 text-start">{t('fields.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {state.items.map((row) => (
                  <tr key={row.id} className="hover:bg-surface-secondary">
                    <td className="p-3 text-start">{t(`movementTypes.${row.movementType}`)}</td>
                    <td className="p-3 text-start">{t(`sourceTypes.${row.sourceType}`)}</td>
                    <td className="p-3 text-start" dir="ltr">{row.productId}</td>
                    <td className="p-3 text-start" dir="ltr">
                      {inventoryFormatScaled(row.quantityDeltaScaled, row.quantityScale)}
                    </td>
                    <td className="p-3 text-start">
                      {new Date(row.occurredAt).toLocaleString()}
                    </td>
                    <td className="p-3 text-start">
                      <button
                        type="button"
                        className={inventoryUiButton}
                        aria-pressed={selectedId === row.id}
                        onClick={() => {
                          setSelectedId(row.id)
                          onSelect?.(row)
                        }}
                      >
                        {t('actions.view')}
                      </button>
                    </td>
                  </tr>
                ))}
                {!state.loading && !state.error && state.items.length === 0 && (
                  <tr>
                    <td className="p-5 text-center" colSpan={6}>
                      {t('messages.empty')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {state.loading && <p role="status">{t('messages.loading')}</p>}
          {state.error && <p role="alert" className="text-danger">{t(state.error)}</p>}

          <footer className="flex items-center justify-between gap-3 text-sm">
            <span>{t('pagination.total', { total: state.total })}</span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                className={inventoryUiButton}
                disabled={page <= 1 || state.loading}
                onClick={() => setPage((value) => value - 1)}
              >
                {t('actions.previous')}
              </button>
              <span>{page} / {pages}</span>
              <button
                type="button"
                className={inventoryUiButton}
                disabled={page >= pages || state.loading}
                onClick={() => setPage((value) => value + 1)}
              >
                {t('actions.next')}
              </button>
            </div>
          </footer>

          {detailKey && (
            <section
              className="space-y-4 rounded-xl border border-line bg-surface-secondary p-4"
              aria-label={t('actions.view')}
            >
              <header className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-semibold">{t('sections.movements')}</h3>
                <button
                  type="button"
                  className={inventoryUiButton}
                  onClick={() => setSelectedId(null)}
                >
                  {t('actions.close')}
                </button>
              </header>

              {(!currentDetail || currentDetail.loading) && (
                <p role="status">{t('messages.loading')}</p>
              )}
              {currentDetail?.error && (
                <p role="alert" className="text-danger">
                  {t(currentDetail.error)}
                </p>
              )}
              {currentDetail?.record && (
                <dl className="grid gap-4 text-sm sm:grid-cols-2 xl:grid-cols-3">
                  <div>
                    <dt className="text-content-secondary">{t('fields.identifier')}</dt>
                    <dd className="break-all font-mono" dir="ltr">{currentDetail.record.id}</dd>
                  </div>
                  <div>
                    <dt className="text-content-secondary">{t('fields.type')}</dt>
                    <dd>{t(`movementTypes.${currentDetail.record.movementType}`)}</dd>
                  </div>
                  <div>
                    <dt className="text-content-secondary">{t('fields.source')}</dt>
                    <dd>{t(`sourceTypes.${currentDetail.record.sourceType}`)}</dd>
                    <dd className="break-all font-mono" dir="ltr">
                      {currentDetail.record.sourceDocumentId}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-content-secondary">{t('fields.productId')}</dt>
                    <dd className="break-all font-mono" dir="ltr">{currentDetail.record.productId}</dd>
                  </div>
                  <div>
                    <dt className="text-content-secondary">{t('fields.variantId')}</dt>
                    <dd className="break-all font-mono" dir="ltr">
                      {currentDetail.record.productVariantId ?? '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-content-secondary">{t('fields.unitId')}</dt>
                    <dd className="break-all font-mono" dir="ltr">{currentDetail.record.unitId}</dd>
                  </div>
                  <div>
                    <dt className="text-content-secondary">{t('fields.quantity')}</dt>
                    <dd dir="ltr">
                      {inventoryFormatScaled(
                        currentDetail.record.quantityDeltaScaled,
                        currentDetail.record.quantityScale
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-content-secondary">{t('fields.date')}</dt>
                    <dd>{new Date(currentDetail.record.occurredAt).toLocaleString()}</dd>
                  </div>
                  <div>
                    <dt className="text-content-secondary">{t('fields.lineKey')}</dt>
                    <dd className="break-all font-mono" dir="ltr">
                      {currentDetail.record.sourceLineKey}
                    </dd>
                  </div>
                </dl>
              )}
            </section>
          )}
        </>
      )}
    </section>
  )
}
