import { UiTable, UiTableHead, UiTh, UiTd } from '../../../components/ui/UiTable'
// src/renderer/src/features/inventory/components/InventoryCountCreateForm.tsx
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  MapPin,
  Plus,
  Save,
  Trash2,
  X
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { STOCK_COUNT_TYPES } from '../../../../../shared/contracts/stock-adjustments-counts'
import type {
  StockCountRecord,
  StockCountType
} from '../../../../../shared/contracts/stock-adjustments-counts'
import {
  MAX_COUNT_PRODUCTS,
  countSelectionDraft,
  isInventoryCountCreateRequest
} from '../../../../../shared/contracts/inventory-count-workflow'
import { AUTO_COUNT_CODE } from '../../../../../shared/contracts/inventory-count-policy'
import { isProductId } from '../../../../../shared/contracts/products'
import {
  INVENTORY_OVERVIEW_METHOD,
  isMatchingInventoryOverview
} from '../../../../../shared/contracts/inventory-overview'
import type {
  InventoryOverviewRequest,
  InventoryOverviewRow
} from '../../../../../shared/contracts/inventory-overview'
import { STORAGE_LOCATION_METHODS } from '../../../../../shared/contracts/storage-locations'
import type {
  StorageLocationRecord,
  StorageLocationListRequest,
  StorageLocationListResult
} from '../../../../../shared/contracts/storage-locations'
import type { InventoryPagedResult } from '../../../../../shared/contracts/inventory-validation'
import {
  inventoryApi,
  inventoryRpc,
  inventoryUiButton,
  inventoryUiControl,
  useInventoryMutation,
  useInventoryPage
} from '../hooks/useInventoryResources'
import type { InventoryScope } from '../hooks/useInventoryResources'
import InventoryOpeningForm from './InventoryOpeningForm'
import InventoryWorkflowFeedback from './InventoryWorkflowFeedback'

export interface InventoryCountCreateFormProps {
  readonly identityKey: string
  readonly scope: InventoryScope
  readonly canManage: boolean
  readonly initialType?: 'OPENING' | 'CYCLE'
  readonly initialSearch?: string
  readonly initialProductId?: string
  readonly allowLocationSelection?: boolean
  readonly canPostOpening?: boolean
  readonly canCreateOpening?: boolean
  readonly canBrowseOpening?: boolean
  readonly initialBlind?: boolean
  readonly initialSelectionMode?: boolean
  readonly onSaved: (record: StockCountRecord) => void
  readonly onCancel: () => void
}

const labels = {
  fa: {
    all: 'تمام اجناس',
    selected: 'اجناس انتخابی',
    search: 'جستجوی نام یا کد جنس...',
    location: 'محل نگهداری',
    allLocations: 'تمام محل‌ها',
    choose: 'اجناس',
    save: 'ایجاد شمارش',
    remove: 'حذف',
    add: 'افزودن',
    formError: 'اجناس و گزینه‌های شمارش را بررسی کنید.'
  },

  ps: {
    all: 'ټول توکي',
    selected: 'ټاکل شوي توکي',
    search: 'د جنس نوم یا کوډ ولټوئ...',
    location: 'ساتنځای',
    allLocations: 'ټول ځایونه',
    choose: 'توکي',
    save: 'شمېرنه جوړول',
    remove: 'لرې کول',
    add: 'زیاتول',
    formError: 'توکي او د شمېرنې انتخابونه وګورئ.'
  },

  en: {
    all: 'All products',
    selected: 'Selected products',
    search: 'Search by product name or code...',
    location: 'Storage location',
    allLocations: 'All locations',
    choose: 'Products',
    save: 'Create count',
    remove: 'Remove',
    add: 'Add',
    formError: 'Check the products and count options.'
  }
} as const

type CountType = Exclude<StockCountType, 'OPENING'>

const countTypes = STOCK_COUNT_TYPES.filter(
  (value): value is CountType => value !== 'OPENING'
)

function CountForm({
  identityKey,
  scope,
  canManage,
  initialSearch = '',
  initialProductId,
  allowLocationSelection = true,
  initialBlind = true,
  initialSelectionMode = false,
  onSaved,
  onCancel
}: InventoryCountCreateFormProps): React.JSX.Element {
  const { t, i18n } = useTranslation('inventory')

  const text =
    labels[
      i18n.language.startsWith('ps')
        ? 'ps'
        : i18n.language.startsWith('en')
          ? 'en'
          : 'fa'
    ]

  const tenantId = identityKey.split(':')[0]

  const [type, setType] = useState<CountType>('CYCLE')
  const [blind, setBlind] = useState(initialBlind)

  const [selectionMode, setSelectionMode] = useState(
    initialSelectionMode || !!initialSearch || !!initialProductId
  )

  const [chosen, setChosen] = useState<InventoryOverviewRow[]>([])
  const [search, setSearch] = useState(initialSearch)

  const [query, setQuery] = useState({
    search: initialSearch.trim(),
    page: 1
  })

  const [location, setLocation] = useState<StorageLocationRecord | null>(null)

  const [locationPage, setLocationPage] = useState(1)
  const [showLocations, setShowLocations] = useState(false)

  const mutation = useInventoryMutation()
  const mounted = useRef(false)
  const prefilled = useRef(false)

  useEffect(() => {
    mounted.current = true

    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(
      () =>
        setQuery((old) =>
          old.search === search.trim()
            ? old
            : {
                search: search.trim(),
                page: 1
              }
        ),
      250
    )

    return () => window.clearTimeout(timer)
  }, [search])

  const picker = useInventoryPage<
    InventoryOverviewRow,
    InventoryOverviewRequest
  >(
    identityKey,

    canManage && selectionMode
      ? {
          ...scope,
          ...query,
          pageSize: 20,
          filter: 'REGISTERED'
        }
      : null,

    async (request) => {
      const result = await inventoryRpc<unknown>(
        INVENTORY_OVERVIEW_METHOD,
        request
      )

      if (!isMatchingInventoryOverview(result, request, tenantId)) {
        throw new Error('INVALID_RESPONSE')
      }

      return result
    },

    (row) =>
      row.tenantId === tenantId &&
      row.legalEntityId === scope.legalEntityId &&
      row.branchId === scope.branchId &&
      row.warehouseId === scope.warehouseId,

    0,
    true
  )

  const pages = Math.max(1, Math.ceil(picker.total / 20))

  const eligible = picker.items.filter(
    (row) =>
      (!initialProductId || row.id === initialProductId) &&
      row.productStatus === 'ACTIVE' &&
      row.unit !== null &&
      row.summary.state === 'CURRENT'
  )

  useEffect(() => {
    if (
      prefilled.current ||
      picker.loading ||
      picker.error ||
      !initialSearch.trim() ||
      query.search !== initialSearch.trim() ||
      search.trim() !== query.search
    )
      return

    prefilled.current = true

    const row = picker.items.find(
      (item) =>
        (!initialProductId || item.id === initialProductId) &&
        item.code.toUpperCase() === initialSearch.trim().toUpperCase() &&
        item.productStatus === 'ACTIVE' &&
        item.unit !== null &&
        item.summary.state === 'CURRENT'
    )

    if (row) {
      setChosen((old) =>
        old.some((item) => item.id === row.id) ? old : [...old, row]
      )
    }
  }, [
    picker.items,
    picker.loading,
    picker.error,
    initialSearch,
    initialProductId,
    query.search,
    search
  ])

  const locations = useInventoryPage<
    StorageLocationRecord,
    StorageLocationListRequest
  >(
    identityKey,

    canManage && allowLocationSelection && showLocations
      ? {
          warehouseId: scope.warehouseId,
          page: locationPage,
          pageSize: 20,
          status: 'ACTIVE'
        }
      : null,

    async (request) => {
      const result = await inventoryRpc<StorageLocationListResult>(
        STORAGE_LOCATION_METHODS.LIST,
        request
      )

      return {
        items: result.items,
        page: result.page,
        pageSize: result.pageSize,
        total: result.total,
        totalPages: Math.ceil(result.total / result.pageSize)
      } satisfies InventoryPagedResult<StorageLocationRecord>
    },

    (row) =>
      row.tenantId === tenantId &&
      row.legalEntityId === scope.legalEntityId &&
      row.branchId === scope.branchId &&
      row.warehouseId === scope.warehouseId &&
      row.status === 'ACTIVE' &&
      isProductId(row.id),

    0,
    true
  )

  const locationPages = Math.max(1, Math.ceil(locations.total / 20))

  function resetSelection(): void {
    setChosen([])
    mutation.clearError()
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (!canManage || mutation.saving || (selectionMode && chosen.length === 0) || (initialProductId && (!selectionMode || chosen.length !== 1 || chosen[0].id !== initialProductId)))
      return

    const input = {
      ...scope,
      countCode: AUTO_COUNT_CODE,
      type,
      isBlindCount: blind,

      ...(location ? { storageLocationId: location.id } : {}),

      ...(selectionMode ? { productIds: chosen.map((row) => row.id) } : {})
    }

    try {
      const result = await mutation.execute(async () => {
        if (!isInventoryCountCreateRequest(input)) {
          throw new Error('INVALID_FORM')
        }

        const record = await inventoryApi.createCount(input)

        if (
          !record ||
          !isProductId(record.id) ||
          record.tenantId !== tenantId ||
          record.legalEntityId !== scope.legalEntityId ||
          record.branchId !== scope.branchId ||
          record.warehouseId !== scope.warehouseId ||
          record.type !== type ||
          record.status !== 'DRAFT' ||
          !/^CNT-[0-9]{6,60}$/.test(record.countCode) ||
          record.storageLocationId !== (location?.id ?? null) ||
          record.isBlindCount !== blind ||
          record.sourceMovementWatermark !==
            (input.productIds ? countSelectionDraft(input.productIds) : null) ||
          !record.requiresApproval
        ) {
          throw new Error('INVALID_RESPONSE')
        }

        return record
      })

      if (mounted.current) {
        onSaved(result)
      }
    } catch {
      return
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="mb-panel mb-pro-surface space-y-2.5 rounded-app-md border border-line bg-surface p-3"
    >
      <h2 className="text-lg font-semibold flex flex-wrap items-center gap-2">
        <ClipboardList
          size={20}
          aria-hidden="true"
          className="text-content-secondary"
        />
        {t('forms.createCount')}
      </h2>

      <fieldset disabled={!canManage || mutation.saving} className="space-y-3">
        <label className="block text-sm">
          {t('fields.type')}

          <select
            className={inventoryUiControl}
            value={type}
            disabled={!!initialProductId}
            onChange={(event) => {
              const next = countTypes.find(
                (value) => value === event.target.value
              )

              if (!next) return

              setType(next)

              if (next === 'FULL') {
                setSelectionMode(false)
              }

              resetSelection()
            }}
          >
            {countTypes.map((value) => (
              <option key={value} value={value}>
                {t(`countTypes.${value}`)}
              </option>
            ))}
          </select>
        </label>

        {allowLocationSelection && (
          <div className="space-y-2">
            <p className="text-sm">
              {text.location}:{' '}
              <strong>{location?.name ?? text.allLocations}</strong>
            </p>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                onClick={() => {
                  setShowLocations((old) => !old)
                  setLocationPage(1)
                }}
              >
                <MapPin size={16} aria-hidden="true" />
                {text.location}
              </button>

              {location && (
                <button
                  type="button"
                  className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                  onClick={() => {
                    setLocation(null)
                    resetSelection()
                  }}
                >
                  <MapPin size={16} aria-hidden="true" />
                  {text.allLocations}
                </button>
              )}
            </div>

            {showLocations && (
              <div className="rounded-app-md border border-line p-2">
                {locations.loading && (
                  <p role="status">{t('messages.loading')}</p>
                )}

                {locations.error && <p role="alert">{t(locations.error)}</p>}

                {locations.items.map((row) => (
                  <button
                    type="button"
                    key={row.id}
                    className="block w-full rounded-app-sm p-2 text-start hover:bg-surface-secondary"
                    disabled={locations.loading || !!locations.error}
                    onClick={() => {
                      setLocation(row)
                      setShowLocations(false)
                      resetSelection()
                    }}
                  >
                    {row.name}
                  </button>
                ))}

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                    disabled={locations.loading || locationPage <= 1}
                    onClick={() => setLocationPage((old) => old - 1)}
                    aria-label={t('actions.previous')}
                    title={t('actions.previous')}
                  >
                    <ChevronLeft
                      size={16}
                      aria-hidden="true"
                      className="rtl:rotate-180"
                    />
                  </button>

                  <span className="text-xs">
                    {locationPage} / {locationPages}
                  </span>

                  <button
                    type="button"
                    className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                    disabled={
                      locations.loading || locationPage >= locationPages
                    }
                    onClick={() => setLocationPage((old) => old + 1)}
                    aria-label={t('actions.next')}
                    title={t('actions.next')}
                  >
                    <ChevronRight
                      size={16}
                      aria-hidden="true"
                      className="rtl:rotate-180"
                    />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {type !== 'FULL' && (
          <label className="block text-sm">
            {text.choose}

            <select
              className={inventoryUiControl}
              value={selectionMode ? 'selected' : 'all'}
              disabled={!!initialProductId}
              onChange={(event) => {
                setSelectionMode(event.target.value === 'selected')

                resetSelection()
              }}
            >
              <option value="all">{text.all}</option>

              <option value="selected">{text.selected}</option>
            </select>
          </label>
        )}

        {selectionMode && (
          <div className="space-y-2">
            <input
              type="search"
              className={inventoryUiControl}
              value={search}
              readOnly={!!initialProductId}
              maxLength={120}
              placeholder={text.search}
              aria-label={text.search}
              onChange={(event) => setSearch(event.target.value)}
            />

            <div className="max-h-56 overflow-y-auto rounded-app-md border border-line divide-y divide-line">
              {picker.loading && (
                <p className="p-2" role="status">
                  {t('messages.loading')}
                </p>
              )}

              {picker.error && (
                <p className="p-2" role="alert">
                  {t(picker.error)}
                </p>
              )}

              {!picker.loading && !picker.error && !eligible.length && (
                <p className="p-2">{t('messages.empty')}</p>
              )}

              {eligible.map((row) => {
                const selected = chosen.some((item) => item.id === row.id)

                return (
                  <div
                    key={row.id}
                    className="flex items-center justify-between gap-2 p-2"
                  >
                    <div>
                      <p>{row.name}</p>

                      <bdi className="text-xs text-content-secondary">
                        {row.code}
                      </bdi>
                    </div>

                    <button
                      type="button"
                      className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                      disabled={
                        selected ||
                        chosen.length >= MAX_COUNT_PRODUCTS ||
                        picker.loading ||
                        !!picker.error ||
                        search.trim() !== query.search
                      }
                      onClick={() =>
                        setChosen((old) =>
                          old.some((item) => item.id === row.id) ||
                          old.length >= MAX_COUNT_PRODUCTS
                            ? old
                            : [...old, row]
                        )
                      }
                    >
                      {!selected && <Plus size={16} aria-hidden="true" />}
                      {selected ? '✓' : text.add}
                    </button>
                  </div>
                )
              })}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                disabled={picker.loading || query.page <= 1}
                onClick={() =>
                  setQuery((old) => ({
                    ...old,
                    page: old.page - 1
                  }))
                }
                aria-label={t('actions.previous')}
                title={t('actions.previous')}
              >
                <ChevronLeft
                  size={16}
                  aria-hidden="true"
                  className="rtl:rotate-180"
                />
              </button>

              <span className="text-xs">
                {query.page} / {pages}
              </span>

              <button
                type="button"
                className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                disabled={picker.loading || query.page >= pages}
                onClick={() =>
                  setQuery((old) => ({
                    ...old,
                    page: old.page + 1
                  }))
                }
                aria-label={t('actions.next')}
                title={t('actions.next')}
              >
                <ChevronRight
                  size={16}
                  aria-hidden="true"
                  className="rtl:rotate-180"
                />
              </button>
            </div>

            <p className="font-medium">
              {text.selected} ({chosen.length})
            </p>

            {chosen.length>0&&<UiTable density="compact" bounded label={text.selected}>
              <UiTableHead><tr><UiTh>{t('fields.product')}</UiTh><UiTh align="center">{text.remove}</UiTh></tr></UiTableHead>
              <tbody>{chosen.map(row=><tr key={row.id}><UiTd>{row.name}</UiTd><UiTd align="center">                <button
                  type="button"
                  className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                  onClick={() =>
                    setChosen((old) => old.filter((item) => item.id !== row.id))
                  }
                  aria-label={text.remove}
                  title={text.remove}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button></UiTd></tr>)}</tbody>
            </UiTable>}
          </div>
        )}

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={blind}
            onChange={(event) => setBlind(event.target.checked)}
          />

          {t('fields.blindCount')}
        </label>
      </fieldset>

      <InventoryWorkflowFeedback
        saving={mutation.saving}
        error={mutation.error === 'errors.invalidForm' ? null : mutation.error}
      />

      {mutation.error === 'errors.invalidForm' && (
        <p role="alert" className="text-sm text-danger">
          {text.formError}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
          disabled={mutation.saving}
          onClick={onCancel}
        >
          <X size={16} aria-hidden="true" />
          {t('actions.cancel')}
        </button>

        <button
          type="submit"
          className={`${inventoryUiButton} bg-brand text-white hover:bg-brand/90 inline-flex items-center justify-center gap-2`}
          disabled={
            !canManage ||
            mutation.saving ||
            (selectionMode && chosen.length === 0)
          }
        >
          <Save size={16} aria-hidden="true" />
          {text.save}
        </button>
      </div>
    </form>
  )
}

export default function InventoryCountCreateForm(
  props: InventoryCountCreateFormProps
): React.JSX.Element {
  const key = JSON.stringify([
    props.identityKey,
    props.scope,
    props.initialType,
    props.initialSearch,
    props.initialProductId,
    props.canManage,
    props.canCreateOpening,
    props.allowLocationSelection,
    props.initialBlind,
    props.initialSelectionMode
  ])

  if (props.initialType === 'OPENING') {
    return (
      <InventoryOpeningForm
        key={key}
        identityKey={props.identityKey}
        scope={props.scope}
        canManage={props.canManage && props.canCreateOpening !== false}
        initialSearch={props.initialSearch}
        initialProductId={props.initialProductId}
        onSaved={props.onSaved}
        onCancel={props.onCancel}
      />
    )
  }

  return <CountForm key={key} {...props} />
}
