// src/renderer/src/features/inventory/components/InventoryCountCreateForm.tsx
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { STOCK_COUNT_TYPES } from '../../../../../shared/contracts/stock-adjustments-counts'

import type {
  StockCountRecord,
  StockCountType
} from '../../../../../shared/contracts/stock-adjustments-counts'

import {
  INVENTORY_COUNT_WORKFLOW_METHODS,
  MAX_COUNT_PRODUCTS,
  countSelectionDraft,
  isInventoryCountCreateRequest
} from '../../../../../shared/contracts/inventory-count-workflow'

import { AUTO_COUNT_CODE } from '../../../../../shared/contracts/inventory-count-policy'

import {
  isInventoryOpeningRequest,
  openingQuantityText
} from '../../../../../shared/contracts/inventory-opening'

import { PRODUCT_METHODS, isProductId } from '../../../../../shared/contracts/products'

import type { ProductRecord, ProductListResult } from '../../../../../shared/contracts/products'

import {
  INVENTORY_OVERVIEW_METHOD,
  isMatchingInventoryOverview
} from '../../../../../shared/contracts/inventory-overview'

import type { InventoryOverviewRequest } from '../../../../../shared/contracts/inventory-overview'

import { STORAGE_LOCATION_METHODS } from '../../../../../shared/contracts/storage-locations'

import type {
  StorageLocationRecord,
  StorageLocationListRequest,
  StorageLocationListResult
} from '../../../../../shared/contracts/storage-locations'

import { findPresetUnit } from '../../../../../shared/contracts/product-presets'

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

import InventoryWorkflowFeedback from './InventoryWorkflowFeedback'

export interface InventoryCountCreateFormProps {
  readonly identityKey: string
  readonly scope: InventoryScope
  readonly canManage: boolean
  readonly onSaved: (record: StockCountRecord) => void
  readonly onCancel: () => void
}

interface PickerRow {
  readonly id: string
  readonly name: string
  readonly code: string
  readonly unitName: string
  readonly unitCode: string
}

interface PickerRequest {
  readonly page: number
  readonly pageSize: number
  readonly search: string
  readonly opening: boolean
}

interface PaginationMetadata {
  readonly page: number
  readonly pageSize: number
  readonly total: number
}

function eligible(row: ProductRecord): boolean {
  return (
    row.status === 'ACTIVE' &&
    row.kind === 'STOCK_ITEM' &&
    row.trackInventory &&
    !row.hasVariants &&
    !row.trackLots &&
    !row.trackSerialNumbers &&
    !row.requiresExpiryDate &&
    !row.isSystemProtected &&
    !!row.baseUnit &&
    row.baseUnit.id === row.baseUnitId
  )
}

function paged<T>(result: PaginationMetadata, items: readonly T[]): InventoryPagedResult<T> {
  return {
    items,
    page: result.page,
    pageSize: result.pageSize,
    total: result.total,
    totalPages: Math.ceil(result.total / result.pageSize)
  }
}

function FormContent({
  identityKey,
  scope,
  canManage,
  onSaved,
  onCancel
}: InventoryCountCreateFormProps): React.JSX.Element {
  const { t, i18n } = useTranslation('inventory')

  const lang = i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa'

  const labels = {
    fa: {
      opening: 'ثبت موجودی اولیه',
      auto: 'شماره خودکار هنگام ذخیره',
      all: 'تمام اجناس ثبت‌شده',
      selected: 'اجناس انتخابی',
      search: 'جستجوی نام یا کد جنس',
      choose: 'انتخاب اجناس',
      amount: 'مقدار واقعی موجودی',
      unit: 'واحد اصلی',
      notes: 'توضیحات اختیاری',
      review: 'ثبت سند برای بررسی',
      direct: 'ثبت نهایی توسط مالک',
      confirm: 'مقدار را با موجودی واقعی تطبیق دادم.',
      prompt: 'مقدار به موجودی واقعی گدام اضافه شود؟',
      openingHelp: 'فقط جنس ساده بدون سابقه موجودی؛ در حالت بررسی، موجودی تغییر نمی‌کند.',
      directHelp: 'فقط مالک یگانه با مجوز معتبر؛ تأیید مستقل ایجاد نمی‌شود.',
      empty: 'جنس واجد شرایط در این صفحه نیست.',
      location: 'محل نگهداری',
      allLocations: 'تمام محل‌های گدام',
      changeLocation: 'انتخاب محل',
      limit: 'حداکثر ۵۰ جنس؛ فقط اجناس دارای مانده ثبت‌شده و معتبر.',
      approval: 'ثبت سند شمارش، موجودی را تغییر نمی‌دهد. اصلاح نهایی نیازمند تأیید معتبر است.'
    },

    ps: {
      opening: 'د لومړنۍ زېرمې ثبت',
      auto: 'شمېره په خپله ټاکل کېږي',
      all: 'ټول ثبت شوي توکي',
      selected: 'ټاکل شوي توکي',
      search: 'د جنس نوم یا کوډ ولټوئ',
      choose: 'توکي وټاکئ',
      amount: 'د زېرمې واقعي مقدار',
      unit: 'اصلي واحد',
      notes: 'اختیاري توضیحات',
      review: 'د کتنې لپاره سند ثبت کړئ',
      direct: 'د مالک وروستی ثبت',
      confirm: 'مقدار مې له واقعي زېرمې سره برابر کړ.',
      prompt: 'مقدار د ګدام زېرمې ته زیات شي؟',
      openingHelp: 'یوازې بې سابقې ساده جنس؛ د کتنې پر مهال زېرمه نه بدلېږي.',
      directHelp: 'یوازې یوازینی مالک له معتبرې اجازې سره؛ خپلواک تایید نه جوړېږي.',
      empty: 'په دې پاڼه کې مناسب جنس نشته.',
      location: 'ساتنځای',
      allLocations: 'د ګدام ټول ځایونه',
      changeLocation: 'ځای ټاکل',
      limit: 'تر ۵۰ توکو؛ یوازې معتبرې ثبت شوې زېرمې.',
      approval: 'د شمېرنې سند زېرمه نه بدلوي. وروستی سمون معتبر تایید غواړي.'
    },

    en: {
      opening: 'Opening inventory',
      auto: 'Number assigned on save',
      all: 'All recorded products',
      selected: 'Selected products',
      search: 'Search product name or code',
      choose: 'Choose products',
      amount: 'Actual opening quantity',
      unit: 'Base unit',
      notes: 'Optional description',
      review: 'Create document for review',
      direct: 'Post directly as owner',
      confirm: 'I checked the quantity against physical stock.',
      prompt: 'Add this quantity to actual warehouse stock?',
      openingHelp: 'Only simple products without stock history; review mode does not change stock.',
      directHelp: 'Only a sole owner with valid permissions; no independent approval is created.',
      empty: 'No eligible product on this page.',
      location: 'Storage location',
      allLocations: 'All warehouse locations',
      changeLocation: 'Choose location',
      limit: 'Up to 50 products with valid recorded balances.',
      approval: 'Creating a count does not change stock. Final adjustment requires valid approval.'
    }
  }[lang]

  const tenantId = identityKey.split(':')[0]

  const [type, setType] = useState<StockCountType>('CYCLE')

  const opening = type === 'OPENING'

  const [blind, setBlind] = useState(true)

  const [selectionMode, setSelectionMode] = useState(false)

  const [chosen, setChosen] = useState<PickerRow[]>([])

  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(1)

  const [location, setLocation] = useState<StorageLocationRecord | null>(null)

  const [showLocations, setShowLocations] = useState(false)

  const [locationPage, setLocationPage] = useState(1)

  const [quantity, setQuantity] = useState('')
  const [description, setDescription] = useState('')
  const [direct, setDirect] = useState(false)
  const [confirmed, setConfirmed] = useState(false)

  const [validationError, setValidationError] = useState<string | null>(null)

  const mutation = useInventoryMutation()
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true

    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setTerm(search.trim())
      setPage(1)
    }, 250)

    return () => window.clearTimeout(timer)
  }, [search])

  const picking = canManage && (opening ? chosen.length === 0 : selectionMode)

  const picker = useInventoryPage<PickerRow, PickerRequest>(
    identityKey,

    picking
      ? {
          page,
          pageSize: 20,
          search: term,
          opening
        }
      : null,

    async (q: PickerRequest): Promise<InventoryPagedResult<PickerRow>> => {
      if (q.opening) {
        const result = await inventoryRpc<ProductListResult>(PRODUCT_METHODS.LIST, {
          page: q.page,
          pageSize: q.pageSize,
          search: q.search,
          status: 'ACTIVE',
          kind: 'STOCK_ITEM'
        })

        if (
          !result ||
          !Array.isArray(result.items) ||
          result.items.length > q.pageSize ||
          result.items.some(
            (row) =>
              !row ||
              row.tenantId !== tenantId ||
              !isProductId(row.id) ||
              typeof row.name !== 'string' ||
              typeof row.code !== 'string'
          )
        ) {
          throw new Error('INVALID_RESPONSE')
        }

        const items: PickerRow[] = result.items.filter(eligible).map((row) => ({
          id: row.id,
          name: row.name,
          code: row.code,
          unitName: row.baseUnit!.name,
          unitCode: row.baseUnit!.code
        }))

        return paged<PickerRow>(result, items)
      }

      const request: InventoryOverviewRequest = {
        ...scope,
        page: q.page,
        pageSize: q.pageSize,
        search: q.search,
        filter: 'REGISTERED'
      }

      const result = await inventoryRpc<unknown>(INVENTORY_OVERVIEW_METHOD, request)

      if (!isMatchingInventoryOverview(result, request, tenantId)) {
        throw new Error('INVALID_RESPONSE')
      }

      const items: PickerRow[] = result.items
        .filter(
          (row) =>
            row.productStatus === 'ACTIVE' && row.summary.state === 'CURRENT' && row.unit !== null
        )
        .map((row) => ({
          id: row.id,
          name: row.name,
          code: row.code,
          unitName: row.unit!.name,
          unitCode: row.unit!.code
        }))

      return paged<PickerRow>(result, items)
    },

    (row) =>
      isProductId(row.id) &&
      typeof row.name === 'string' &&
      typeof row.code === 'string' &&
      typeof row.unitName === 'string' &&
      typeof row.unitCode === 'string'
  )

  const locations = useInventoryPage<StorageLocationRecord, StorageLocationListRequest>(
    identityKey,

    canManage && !opening && showLocations
      ? {
          warehouseId: scope.warehouseId,
          page: locationPage,
          pageSize: 20,
          status: 'ACTIVE'
        }
      : null,

    async (q: StorageLocationListRequest): Promise<InventoryPagedResult<StorageLocationRecord>> => {
      const result = await inventoryRpc<StorageLocationListResult>(STORAGE_LOCATION_METHODS.LIST, q)

      return paged<StorageLocationRecord>(result, result.items)
    },

    (row) =>
      row.tenantId === tenantId &&
      row.legalEntityId === scope.legalEntityId &&
      row.branchId === scope.branchId &&
      row.warehouseId === scope.warehouseId &&
      row.status === 'ACTIVE' &&
      isProductId(row.id) &&
      typeof row.name === 'string'
  )

  const product = chosen[0]

  function resetSelection(): void {
    setChosen([])
    setQuantity('')
    setConfirmed(false)
    setValidationError(null)
    mutation.clearError()
  }

  function toggle(row: PickerRow): void {
    if (opening) {
      setChosen([row])
    } else {
      setChosen((old) =>
        old.some((item) => item.id === row.id)
          ? old.filter((item) => item.id !== row.id)
          : old.length < MAX_COUNT_PRODUCTS
            ? [...old, row]
            : old
      )
    }

    setConfirmed(false)
  }

  function unitName(row: PickerRow): string {
    return findPresetUnit(row.unitCode)?.names[lang] ?? row.unitName
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (!canManage || mutation.saving) return

    setValidationError(null)

    try {
      let record: StockCountRecord

      if (opening) {
        const input = {
          ...scope,
          type: 'OPENING' as const,
          productId: product?.id ?? '',
          quantity: quantity.trim(),
          description: description.trim() || null,

          ...(direct
            ? {
                ownerConfirmed: true as const
              }
            : {})
        }

        if (!confirmed || !product || !isInventoryOpeningRequest(input)) {
          setValidationError('errors.invalidForm')
          return
        }

        if (
          direct &&
          !window.confirm(`${product.name} · ${quantity} ${unitName(product)}\n${labels.prompt}`)
        )
          return

        record = await mutation.execute(() =>
          inventoryRpc<StockCountRecord>(INVENTORY_COUNT_WORKFLOW_METHODS.CREATE, input)
        )

        if (
          !record ||
          !/^OPN-[0-9]{6,60}$/.test(record.countCode) ||
          record.expectedLineCount !== 1 ||
          record.requiresApproval === direct ||
          (direct && record.status !== 'POSTED')
        ) {
          throw new Error('INVALID_RESPONSE')
        }
      } else {
        const input = {
          ...scope,

          countCode: AUTO_COUNT_CODE,
          type,
          isBlindCount: blind,

          ...(location
            ? {
                storageLocationId: location.id
              }
            : {}),

          ...(selectionMode
            ? {
                productIds: chosen.map((row) => row.id)
              }
            : {})
        }

        if (!isInventoryCountCreateRequest(input)) {
          setValidationError('errors.invalidForm')
          return
        }

        record = await mutation.execute(() => inventoryApi.createCount(input))

        if (
          !record ||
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
      }

      if (
        !record ||
        !isProductId(record.id) ||
        record.tenantId !== tenantId ||
        record.legalEntityId !== scope.legalEntityId ||
        record.branchId !== scope.branchId ||
        record.warehouseId !== scope.warehouseId ||
        record.type !== type
      ) {
        throw new Error('INVALID_RESPONSE')
      }

      if (mounted.current) {
        onSaved(record)
      }
    } catch (error: unknown) {
      if (mounted.current && error instanceof Error && error.message === 'INVALID_RESPONSE') {
        setValidationError('errors.invalidResponse')
      }
    }
  }

  const invalid = opening
    ? !product || !confirmed || openingQuantityText(quantity) === null
    : selectionMode && chosen.length === 0

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="space-y-4 rounded-2xl border border-line bg-surface p-4"
    >
      <h2 className="text-lg font-bold">{opening ? labels.opening : t('forms.createCount')}</h2>

      <fieldset disabled={!canManage || mutation.saving} className="space-y-4">
        <label className="block text-sm">
          {t('fields.type')}

          <select
            className={inventoryUiControl}
            value={type}
            onChange={(event) => {
              const next = STOCK_COUNT_TYPES.find((item) => item === event.target.value)

              if (!next) return

              setType(next)
              setSelectionMode(false)
              setLocation(null)
              setShowLocations(false)
              setDirect(false)
              setSearch('')
              setTerm('')
              setPage(1)
              resetSelection()
            }}
          >
            {STOCK_COUNT_TYPES.map((item) => (
              <option key={item} value={item}>
                {item === 'OPENING' ? labels.opening : t(`countTypes.${item}`)}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-sm">
          {t('fields.code')}

          <input className={inventoryUiControl} readOnly value={labels.auto} />
        </label>

        {!opening && (
          <>
            <div className="space-y-2 rounded-xl border border-line p-3">
              <p className="text-sm font-semibold">
                {labels.location}: {location?.name ?? labels.allLocations}
              </p>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={inventoryUiButton}
                  onClick={() => setShowLocations((old) => !old)}
                >
                  {labels.changeLocation}
                </button>

                {location && (
                  <button
                    type="button"
                    className={inventoryUiButton}
                    onClick={() => {
                      setLocation(null)
                      resetSelection()
                    }}
                  >
                    {labels.allLocations}
                  </button>
                )}
              </div>

              {showLocations && (
                <>
                  {locations.loading && <p>{t('messages.loading')}</p>}

                  {locations.error && (
                    <p role="alert">
                      {t(locations.error, {
                        defaultValue: t('errors.INVALID_REQUEST')
                      })}
                    </p>
                  )}

                  {locations.items.map((row) => (
                    <button
                      type="button"
                      key={row.id}
                      className="block w-full rounded-lg p-2 text-start hover:bg-surface-secondary"
                      onClick={() => {
                        setLocation(row)
                        setShowLocations(false)
                        resetSelection()
                      }}
                    >
                      {row.name}
                      {' · '}
                      <bdi>{row.code}</bdi>
                    </button>
                  ))}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className={inventoryUiButton}
                      disabled={locations.loading || locationPage <= 1}
                      onClick={() => setLocationPage((n) => n - 1)}
                    >
                      {t('actions.previous')}
                    </button>

                    <span>
                      {locationPage} / {Math.max(1, Math.ceil(locations.total / 20))}
                    </span>

                    <button
                      type="button"
                      className={inventoryUiButton}
                      disabled={
                        locations.loading || locationPage >= Math.ceil(locations.total / 20)
                      }
                      onClick={() => setLocationPage((n) => n + 1)}
                    >
                      {t('actions.next')}
                    </button>
                  </div>
                </>
              )}
            </div>

            {type !== 'FULL' && (
              <label className="block text-sm">
                {labels.choose}

                <select
                  className={inventoryUiControl}
                  value={selectionMode ? 'selected' : 'all'}
                  onChange={(event) => {
                    setSelectionMode(event.target.value === 'selected')

                    resetSelection()
                  }}
                >
                  <option value="all">{labels.all}</option>

                  <option value="selected">{labels.selected}</option>
                </select>
              </label>
            )}

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={blind}
                onChange={(event) => setBlind(event.target.checked)}
              />

              {t('fields.blindCount')}
            </label>

            <p className="text-xs text-content-secondary">{labels.approval}</p>
          </>
        )}

        {(opening || selectionMode) && (
          <>
            <p className="text-xs text-content-secondary">
              {opening ? labels.openingHelp : labels.limit}
            </p>

            {chosen.length > 0 && (
              <div className="space-y-1 rounded-xl border border-line p-2">
                {chosen.map((row) => (
                  <div className="flex items-center justify-between gap-2" key={row.id}>
                    <span>
                      {row.name}
                      {' · '}
                      <bdi>{row.code}</bdi>
                      {' · '}
                      {unitName(row)}
                    </span>

                    <button
                      type="button"
                      className={inventoryUiButton}
                      onClick={() => {
                        setChosen((old) => old.filter((item) => item.id !== row.id))

                        setQuantity('')
                        setConfirmed(false)
                      }}
                    >
                      {t('actions.close')}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {picking && (
              <>
                <input
                  type="search"
                  className={inventoryUiControl}
                  value={search}
                  maxLength={100}
                  placeholder={labels.search}
                  aria-label={labels.search}
                  onChange={(event) => setSearch(event.target.value)}
                />

                <div className="max-h-64 overflow-y-auto rounded-xl border border-line p-2">
                  {picker.loading && <p>{t('messages.loading')}</p>}

                  {picker.error && (
                    <p role="alert">
                      {t(picker.error, {
                        defaultValue: t('errors.INVALID_REQUEST')
                      })}
                    </p>
                  )}

                  {!picker.loading && !picker.error && !picker.items.length && (
                    <p>{labels.empty}</p>
                  )}

                  {picker.items.map((row) => {
                    const active = chosen.some((item) => item.id === row.id)

                    return (
                      <button
                        type="button"
                        key={row.id}
                        aria-pressed={active}
                        disabled={
                          picker.loading ||
                          term !== search.trim() ||
                          (!opening && !active && chosen.length >= MAX_COUNT_PRODUCTS)
                        }
                        className={`block w-full rounded-lg p-2 text-start ${
                          active ? 'bg-brand-soft text-brand' : 'hover:bg-surface-secondary'
                        }`}
                        onClick={() => toggle(row)}
                      >
                        <span className="block font-medium">{row.name}</span>

                        <bdi className="text-xs">{row.code}</bdi>
                      </button>
                    )
                  })}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className={inventoryUiButton}
                    disabled={picker.loading || page <= 1}
                    onClick={() => setPage((n) => n - 1)}
                  >
                    {t('actions.previous')}
                  </button>

                  <span>
                    {page} / {Math.max(1, Math.ceil(picker.total / 20))}
                  </span>

                  <button
                    type="button"
                    className={inventoryUiButton}
                    disabled={picker.loading || page >= Math.ceil(picker.total / 20)}
                    onClick={() => setPage((n) => n + 1)}
                  >
                    {t('actions.next')}
                  </button>

                  <button
                    type="button"
                    className={inventoryUiButton}
                    disabled={picker.loading}
                    onClick={picker.refresh}
                  >
                    {t('actions.refresh')}
                  </button>
                </div>
              </>
            )}
          </>
        )}

        {opening && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                {labels.amount} *
                <input
                  className={inventoryUiControl}
                  required
                  dir="ltr"
                  inputMode="decimal"
                  maxLength={48}
                  value={quantity}
                  onChange={(event) => {
                    setQuantity(event.target.value)
                    setConfirmed(false)
                  }}
                />
              </label>

              <label className="block text-sm">
                {labels.unit}

                <input
                  className={inventoryUiControl}
                  readOnly
                  value={product ? unitName(product) : '—'}
                />
              </label>
            </div>

            <label className="block text-sm">
              {labels.notes}

              <input
                className={inventoryUiControl}
                maxLength={500}
                value={description}
                onChange={(event) => {
                  setDescription(event.target.value)
                  setConfirmed(false)
                }}
              />
            </label>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={direct}
                onChange={(event) => {
                  setDirect(event.target.checked)
                  setConfirmed(false)
                  mutation.clearError()
                }}
              />

              {labels.direct}
            </label>

            {direct && <p className="text-xs text-content-secondary">{labels.directHelp}</p>}

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
              />

              {labels.confirm}
            </label>
          </>
        )}
      </fieldset>

      <InventoryWorkflowFeedback
        saving={mutation.saving}
        error={validationError ?? mutation.error}
      />

      <div className="flex gap-3">
        <button
          type="submit"
          className={inventoryUiButton}
          disabled={!canManage || mutation.saving || invalid}
        >
          {opening ? (direct ? labels.direct : labels.review) : t('actions.createCount')}
        </button>

        <button
          type="button"
          className={inventoryUiButton}
          disabled={mutation.saving}
          onClick={onCancel}
        >
          {t('actions.cancel')}
        </button>
      </div>
    </form>
  )
}

export default function InventoryCountCreateForm(
  props: InventoryCountCreateFormProps
): React.JSX.Element {
  return (
    <FormContent
      key={JSON.stringify([props.identityKey, props.scope, props.canManage])}
      {...props}
    />
  )
}
