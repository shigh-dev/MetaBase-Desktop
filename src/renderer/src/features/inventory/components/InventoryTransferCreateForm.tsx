import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/inventory/components/InventoryTransferCreateForm.tsx
import {
  ChevronLeft,
  ChevronRight,
  FilePlus,
  Plus,
  RefreshCw,
  Trash2,
  Truck
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  decimalTransferQuantity,
  isInventoryLocalTransferRequest,
  isInventoryTransferCreateRequest,
  MAX_LOCAL_TRANSFER_LINES
} from '../../../../../shared/contracts/inventory-transfers'
import type {
  InventoryTransferRecord,
  InventoryTransferOption,
  InventoryTransferSource,
  InventoryLocalTransferRequest,
  InventoryTransferCreateRequest
} from '../../../../../shared/contracts/inventory-transfers'
import {
  isInventoryUuid,
  isInventoryPositiveInt64,
  isInventoryScale
} from '../../../../../shared/contracts/inventory-validation'
import type { WarehouseRecord } from '../../../../../shared/contracts/warehouses'
import type { WorkspaceBranch } from '../../../../../shared/contracts/workspace'
import { useWarehouses } from '../../warehouses/hooks/useWarehouseCore'
import {
  inventoryApi,
  inventoryUiButton,
  inventoryUiControl,
  useInventoryMutation,
  useInventoryPage
} from '../hooks/useInventoryResources'
import type { InventoryScope } from '../hooks/useInventoryResources'
import { transferText, type InventoryProductTarget } from '../ui-policy'
import { findPresetUnit } from '../../../../../shared/contracts/product-presets'
import InventoryWorkflowFeedback from './InventoryWorkflowFeedback'

export interface InventoryTransferCreateFormProps {
  readonly identityKey: string
  readonly source: InventoryScope
  readonly sourceName: string
  readonly productTarget?: InventoryProductTarget
  readonly canManage: boolean
  readonly canLocal: boolean
  readonly localBranches: readonly WorkspaceBranch[]
  readonly legacyBranches: readonly WorkspaceBranch[]
  readonly onSaved: (record: InventoryTransferRecord) => void
  readonly onCancel: () => void
}

type Mode = 'DIRECT' | 'DISPATCH' | 'DRAFT'

type Item = {
  readonly option: InventoryTransferOption
  readonly quantity: string
}

type Attempt =
  | { readonly mode: 'LOCAL'; readonly request: InventoryLocalTransferRequest }
  | { readonly mode: 'DRAFT'; readonly request: InventoryTransferCreateRequest }

export function normalizeTransferQuantity(value: string): string {
  return value
    .trim()
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632))
    .replace(/٫/g, '.')
}

export function isTransferOption(row: InventoryTransferOption): boolean {
  return (
    isInventoryUuid(row.balanceId) &&
    isInventoryUuid(row.productId) &&
    isInventoryUuid(row.productVariantId) &&
    isInventoryUuid(row.unitId) &&
    typeof row.productName === 'string' &&
    !!row.productName &&
    typeof row.productCode === 'string' &&
    typeof row.unitName === 'string' &&
    typeof row.unitCode === 'string' &&
    (row.variantName === null || typeof row.variantName === 'string') &&
    isInventoryScale(row.quantityScale) &&
    isInventoryPositiveInt64(row.availableQuantityScaled)
  )
}

export function eligibleTransferDestination(
  row: WarehouseRecord,
  source: InventoryScope,
  simple: boolean
): boolean {
  return (
    row.legalEntityId === source.legalEntityId &&
    row.id !== source.warehouseId &&
    row.status === 'ACTIVE' &&
    row.archivedAt === null &&
    row.allowTransfers &&
    row.allowReceiving &&
    !row.isVirtualWarehouse &&
    !row.isQuarantineWarehouse &&
    (!simple || (!row.requireLocationTracking && !row.requireBinTracking))
  )
}

export function matchesTransferResult(
  row: InventoryTransferRecord,
  attempt: Attempt
): boolean {
  const q = attempt.request

  return (
    !!row &&
    isInventoryUuid(row.id) &&
    typeof row.transferCode === 'string' &&
    !!row.transferCode &&
    Number.isSafeInteger(row.version) &&
    row.version >= 1 &&
    row.legalEntityId === q.legalEntityId &&
    row.fromBranchId === q.fromBranchId &&
    row.fromWarehouseId === q.fromWarehouseId &&
    row.toBranchId === q.toBranchId &&
    row.toWarehouseId === q.toWarehouseId &&
    (attempt.mode === 'DRAFT'
      ? row.status === 'DRAFT' && row.requiresApproval === true
      : row.requiresApproval === false &&
        row.approvalReference === `LOCAL_OWNER:${row.id}` &&
        row.expectedLineCount === attempt.request.lines.length &&
        row.shippedLineCount === attempt.request.lines.length &&
        (row.status === 'RECEIVED'
          ? row.receivedLineCount === attempt.request.lines.length
          : attempt.request.mode === 'DISPATCH' && row.status === 'IN_TRANSIT'))
  )
}

function Content({
  identityKey,
  source,
  sourceName,
  productTarget,
  canManage,
  canLocal,
  localBranches,
  legacyBranches,
  onSaved,
  onCancel
}: InventoryTransferCreateFormProps): React.JSX.Element {
  const { t, i18n } = useTranslation('inventory')
  const text = transferText(i18n.language)

  const language = i18n.language.startsWith('ps')
    ? 'ps'
    : i18n.language.startsWith('en')
      ? 'en'
      : 'fa'

  const unitName = (row: InventoryTransferOption) =>
    findPresetUnit(row.unitCode)?.names[language] ?? row.unitName

  const [mode, setMode] = useState<Mode>(canLocal || productTarget ? 'DIRECT' : 'DRAFT')
  const [branchId, setBranchId] = useState('')
  const [warehouse, setWarehouse] = useState<WarehouseRecord | null>(null)
  const [warehousePage, setWarehousePage] = useState(1)
  const [searchDraft, setSearchDraft] = useState(productTarget?.code ?? '')
  const [search, setSearch] = useState(productTarget?.code ?? '')
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState('')
  const [quantity, setQuantity] = useState('')
  const [items, setItems] = useState<readonly Item[]>([])
  const [description, setDescription] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [validation, setValidation] = useState<string | null>(null)
  const [attempt, setAttempt] = useState<Attempt | null>(null)

  const pending = useRef<Attempt | null>(null)
  const busy = useRef(false)
  const mounted = useRef(false)
  const mutation = useInventoryMutation()

  const simple = mode !== 'DRAFT'
  const allowed = simple ? canLocal : canManage
  const locked = mutation.saving || attempt !== null

  const branches = (simple ? localBranches : legacyBranches).filter(
    (row) => row.legalEntityId === source.legalEntityId
  )

  const destinationBranch =
    branches.find((row) => row.id === branchId) ??
    branches.find((row) => row.id === source.branchId) ??
    branches[0]

  const q: InventoryTransferSource = {
    legalEntityId: source.legalEntityId,
    fromBranchId: source.branchId,
    fromWarehouseId: source.warehouseId
  }

  const warehouses = useWarehouses(
    identityKey,
    allowed && destinationBranch
      ? {
          legalEntityId: source.legalEntityId,
          branchId: destinationBranch.id,
          page: warehousePage,
          pageSize: 50,
          status: 'ACTIVE'
        }
      : null
  )

  const eligible = warehouses.items.filter((row) =>
    eligibleTransferDestination(row, source, simple)
  )

  const dest =
    warehouse &&
    destinationBranch?.id === warehouse.branchId &&
    eligibleTransferDestination(warehouse, source, simple)
      ? warehouse
      : null

  const options = useInventoryPage(
    identityKey,
    simple && canLocal
      ? {
          ...q,
          page,
          pageSize: 25,
          ...(search ? { search } : {})
        }
      : null,
    inventoryApi.transferOptions,
    isTransferOption,
    0,
    true
  )

  const eligibleOptions = productTarget ? options.items.filter(row => row.productId === productTarget.id) : options.items
  const selected =
    !options.loading && !options.error
      ? eligibleOptions.find((row) => row.balanceId === selectedId)
      : undefined

  const quantityScaled = selected
    ? decimalTransferQuantity(
        normalizeTransferQuantity(quantity),
        selected.quantityScale
      )
    : null

  const canAdd =
    !!selected &&
    quantityScaled !== null &&
    BigInt(quantityScaled) <= BigInt(selected.availableQuantityScaled) &&
    (items.length < MAX_LOCAL_TRANSFER_LINES ||
      items.some((row) => row.option.balanceId === selectedId))

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchDraft.trim())
      setPage(1)
    }, 250)

    return () => window.clearTimeout(timer)
  }, [searchDraft])

  useEffect(() => {
    const max = Math.max(1, Math.ceil(warehouses.total / 50))

    if (!warehouses.loading && !warehouses.error && warehousePage > max) {
      setWarehousePage(max)
    }
  }, [warehouses.total, warehouses.loading, warehouses.error, warehousePage])

  useEffect(() => {
    const max = Math.max(1, Math.ceil(options.total / 25))

    if (!options.loading && !options.error && page > max) {
      setPage(max)
    }
  }, [options.total, options.loading, options.error, page])

  function changeMode(value: Mode): void {
    if (locked || value === mode || (value === 'DRAFT' && items.length > 0))
      return

    if ((mode === 'DRAFT') !== (value === 'DRAFT')) {
      setWarehouse(null)
      setBranchId('')
      setWarehousePage(1)
      setSelectedId('')
      setQuantity('')
    }

    setMode(value)
    setConfirmed(false)
    setValidation(null)
    mutation.clearError()
  }

  function add(): void {
    if (!canAdd || !selected || locked) {
      setValidation(text.invalidQuantity)
      return
    }

    const item = {
      option: selected,
      quantity: normalizeTransferQuantity(quantity)
    }

    setItems((old) => [
      ...old.filter((row) => row.option.balanceId !== selected.balanceId),
      item
    ])

    setSelectedId('')
    setQuantity('')
    setConfirmed(false)
    setValidation(null)
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (busy.current || !allowed) return

    let next = pending.current

    if (!next) {
      if (
        !dest ||
        !destinationBranch ||
        warehouses.loading ||
        warehouses.error ||
        !confirmed ||
        (simple && (!items.length || !!selectedId || !!quantity.trim()))
      )
        return

      const common = {
        ...q,
        toBranchId: dest.branchId,
        toWarehouseId: dest.id,
        ...(description.trim() ? { description: description.trim() } : {}),
        idempotencyKey: crypto.randomUUID()
      }

      if (mode === 'DRAFT') {
        if (!isInventoryTransferCreateRequest(common)) {
          setValidation(t('errors.invalidForm'))
          return
        }

        next = { mode: 'DRAFT', request: common }
      } else {
        const request: InventoryLocalTransferRequest = {
          ...common,
          mode,
          confirmed: true,
          lines: items.map((row) => ({
            balanceId: row.option.balanceId,
            quantity: row.quantity
          }))
        }

        if (!isInventoryLocalTransferRequest(request)) {
          setValidation(t('errors.invalidForm'))
          return
        }

        next = { mode: 'LOCAL', request }
      }

      pending.current = next
      setAttempt(next)
    }

    const fixed = next

    busy.current = true
    setValidation(null)

    try {
      const result = await mutation.execute(async () => {
        const row =
          fixed.mode === 'LOCAL'
            ? await inventoryApi.localTransfer(fixed.request)
            : await inventoryApi.createTransfer(fixed.request)

        if (!matchesTransferResult(row, fixed)) {
          throw new Error('INVALID_RESPONSE')
        }

        return row
      })

      if (mounted.current) onSaved(result)
    } catch {
      if (mounted.current) setValidation(text.uncertain)
    } finally {
      busy.current = false
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="space-y-3"
      aria-label={t('forms.createTransfer')}
    >
      <h2 className="text-lg font-bold flex flex-wrap items-center gap-2">
        <Truck
          size={20}
          aria-hidden="true"
          className="text-content-secondary"
        />
        {t('forms.createTransfer')}
      </h2>

      {!allowed && <p role="alert">{text.unavailable}</p>}

      <fieldset
        disabled={locked || !allowed}
        className="space-y-3 disabled:opacity-80"
      >
        <div className="flex flex-wrap gap-2">
          {canLocal &&
            (['DIRECT', 'DISPATCH'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                className={`${inventoryUiButton} ${
                  mode === value ? 'bg-brand-soft text-brand' : ''
                }`}
                onClick={() => changeMode(value)}
              >
                {value === 'DIRECT' ? text.direct : text.dispatch}
              </button>
            ))}

          {canManage && !productTarget && (
            <button
              type="button"
              className={`${inventoryUiButton} ${
                mode === 'DRAFT' ? 'bg-brand-soft text-brand' : ''
              } inline-flex items-center justify-center gap-2`}
              aria-pressed={mode === 'DRAFT'}
              disabled={items.length > 0 || !!selectedId || !!quantity.trim()}
              onClick={() => changeMode('DRAFT')}
            >
              <FilePlus size={16} aria-hidden="true" />
              {text.draft}
            </button>
          )}
        </div>

        {mode !== 'DIRECT' && (
          <p className="text-xs text-content-secondary">
            {mode === 'DISPATCH'
              ? text.dispatchHelp
              : language === 'ps'
                ? 'مسوده زېرمه نه بدلوي.'
                : language === 'en'
                  ? 'A draft does not change stock.'
                  : 'پیش‌نویس موجودی را تغییر نمی‌دهد.'}
          </p>
        )}

        <p className="text-sm">
          <span className="text-content-secondary">{text.source}: </span>
          <strong>{sourceName}</strong>
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            {language === 'ps'
              ? 'د مقصد څانګه'
              : language === 'en'
                ? 'Destination branch'
                : 'شعبه مقصد'}

            <select
              className={inventoryUiControl}
              value={destinationBranch?.id ?? ''}
              onChange={(e) => {
                setBranchId(e.target.value)
                setWarehouse(null)
                setWarehousePage(1)
                setConfirmed(false)
              }}
            >
              {!destinationBranch && (
                <option value="">{text.selectBranch}</option>
              )}
              {branches.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </select>
          </label>

          <label className="text-sm">
            {language === 'ps'
              ? 'د مقصد ګدام'
              : language === 'en'
                ? 'Destination warehouse'
                : 'گدام مقصد'}

            <select
              className={inventoryUiControl}
              value={dest?.id ?? ''}
              disabled={warehouses.loading || !!warehouses.error}
              onChange={(e) => {
                setWarehouse(
                  eligible.find((row) => row.id === e.target.value) ?? null
                )
                setConfirmed(false)
              }}
            >
              <option value="">{text.selectWarehouse}</option>

              {dest && !eligible.some((row) => row.id === dest.id) && (
                <option value={dest.id}>{dest.name}</option>
              )}

              {eligible.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name} · {row.code}
                </option>
              ))}
            </select>
          </label>
        </div>

        {warehouses.loading && <p role="status">{t('messages.loading')}</p>}
        {warehouses.error && <p role="alert">{t(warehouses.error)}</p>}

        {!warehouses.loading && !warehouses.error && !eligible.length && (
          <p className="text-sm">{text.emptyDest}</p>
        )}

        {warehouses.total > 50 && (
          <div className="flex gap-2">
            <button
              type="button"
              className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
              disabled={warehousePage <= 1 || warehouses.loading}
              onClick={() => setWarehousePage((n) => n - 1)}
              aria-label={t('actions.previous')}
              title={t('actions.previous')}
            >
              <ChevronLeft
                size={16}
                aria-hidden="true"
                className="rtl:rotate-180"
              />
            </button>

            <span>
              {warehousePage}/{Math.ceil(warehouses.total / 50)}
            </span>

            <button
              type="button"
              className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
              disabled={
                warehousePage * 50 >= warehouses.total || warehouses.loading
              }
              onClick={() => setWarehousePage((n) => n + 1)}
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
        )}

        {simple && (
          <section className="space-y-3 rounded-app-md border border-line p-3">
            <h3 className="font-semibold">
              {t('sections.transferLines')} ({items.length}/
              {MAX_LOCAL_TRANSFER_LINES})
            </h3>

            <input
              type="search"
              aria-label={text.search}
              className={inventoryUiControl}
              placeholder={text.search}
              maxLength={120}
              value={searchDraft}
              readOnly={!!productTarget}
              onChange={(e) => {
                setSearchDraft(e.target.value)
                setSelectedId('')
                setQuantity('')
              }}
            />

            <label className="block text-sm">
              {text.selectProduct}
              <select
                className={inventoryUiControl}
                value={selectedId}
                disabled={
                  options.loading ||
                  !!options.error ||
                  searchDraft.trim() !== search
                }
                onChange={(e) => {
                  setSelectedId(e.target.value)
                  setQuantity(
                    items.find((row) => row.option.balanceId === e.target.value)
                      ?.quantity ?? ''
                  )
                }}
              >
                <option value="">{text.selectProduct}</option>

                {eligibleOptions.map((row) => (
                  <option key={row.balanceId} value={row.balanceId}>
                    {row.productName} · {row.productCode}
                    {row.variantName ? ` · ${row.variantName}` : ''}
                    {' · '}
                    {formatDisplayScaled(
                      row.availableQuantityScaled,
                      row.quantityScale
                    )}{' '}
                    {unitName(row)}
                  </option>
                ))}
              </select>
            </label>

            {options.loading && <p role="status">{t('messages.loading')}</p>}
            {options.error && <p role="alert">{t(options.error)}</p>}

            {!options.loading && !options.error && !eligibleOptions.length && (
              <p>{text.emptyOptions}</p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                disabled={page <= 1 || options.loading}
                onClick={() => {
                  setPage((n) => n - 1)
                  setSelectedId('')
                  setQuantity('')
                }}
                aria-label={t('actions.previous')}
                title={t('actions.previous')}
              >
                <ChevronLeft
                  size={16}
                  aria-hidden="true"
                  className="rtl:rotate-180"
                />
              </button>

              <span>
                {page}/{Math.max(1, Math.ceil(options.total / 25))}
              </span>

              <button
                type="button"
                className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                disabled={page * 25 >= options.total || options.loading}
                onClick={() => {
                  setPage((n) => n + 1)
                  setSelectedId('')
                  setQuantity('')
                }}
                aria-label={t('actions.next')}
                title={t('actions.next')}
              >
                <ChevronRight
                  size={16}
                  aria-hidden="true"
                  className="rtl:rotate-180"
                />
              </button>

              <button
                type="button"
                className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                disabled={options.loading}
                onClick={() => {
                  setSelectedId('')
                  setQuantity('')
                  options.refresh()
                }}
                aria-label={t('actions.refresh')}
                title={t('actions.refresh')}
              >
                <RefreshCw size={16} aria-hidden="true" />
              </button>
            </div>

            {selected && (
              <p className="text-sm">
                {text.available}:{' '}
                <bdi>
                  {formatDisplayScaled(
                    selected.availableQuantityScaled,
                    selected.quantityScale
                  )}{' '}
                  {unitName(selected)}
                </bdi>
              </p>
            )}

            <div className="flex items-end gap-2">
              <label className="flex-1 text-sm">
                {text.quantity}
                <input
                  className={inventoryUiControl}
                  dir="ltr"
                  inputMode="decimal"
                  maxLength={38}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                />
              </label>

              <button
                type="button"
                className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                disabled={!canAdd || searchDraft.trim() !== search}
                onClick={add}
              >
                <Plus size={16} aria-hidden="true" />
                {text.add}
              </button>
            </div>

            <div className="mb-pro-table-scroll ">
              <table className="mb-pro-table text-start w-full" data-density="compact">
                <thead>
                  <tr>
                    <th className="whitespace-nowrap font-semibold text-xs text-start p-2">{t('fields.product')}</th>
                    <th className="whitespace-nowrap font-semibold text-xs text-start p-2">{text.quantity}</th>
                    <th className="whitespace-nowrap font-semibold text-xs p-2" />
                  </tr>
                </thead>

                <tbody>
                  {items.map((item) => (
                    <tr
                      className="border-t border-line"
                      key={item.option.balanceId}
                    >
                      <td className="p-2">
                        {item.option.productName} · {item.option.productCode}
                        {item.option.variantName
                          ? ` · ${item.option.variantName}`
                          : ''}
                      </td>

                      <td className="p-2">
                        <bdi>
                          {item.quantity} {unitName(item.option)}
                        </bdi>
                      </td>

                      <td className="p-2">
                        <button
                          type="button"
                          className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                          onClick={() => {
                            setItems((old) =>
                              old.filter(
                                (row) =>
                                  row.option.balanceId !== item.option.balanceId
                              )
                            )
                            setConfirmed(false)
                          }}
                          aria-label={text.remove}
                          title={text.remove}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {!items.length && (
              <p className="text-sm text-content-secondary">{text.noLines}</p>
            )}
          </section>
        )}

        <label className="block text-sm">
          {t('fields.description')}
          <textarea
            className={inventoryUiControl}
            maxLength={500}
            rows={2}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value)
              setConfirmed(false)
            }}
          />
        </label>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          {text.confirmed}
        </label>
      </fieldset>

      {validation && (
        <p role="alert" className="text-sm text-danger">
          {validation}
        </p>
      )}

      <InventoryWorkflowFeedback
        saving={mutation.saving}
        error={mutation.error}
      />

      <div className="flex gap-2">
        <button
          type="submit"
          className={`${inventoryUiButton} bg-brand text-white`}
          disabled={
            mutation.saving ||
            !allowed ||
            (!attempt &&
              (!dest ||
                !confirmed ||
                warehouses.loading ||
                !!warehouses.error ||
                (simple &&
                  (!items.length || !!selectedId || !!quantity.trim()))))
          }
        >
          {attempt
            ? text.retry
            : mode === 'DIRECT'
              ? text.direct
              : mode === 'DISPATCH'
                ? text.dispatch
                : text.draft}
        </button>

        <button
          type="button"
          disabled={mutation.saving}
          className={inventoryUiButton}
          onClick={onCancel}
        >
          {attempt ? text.closeReview : t('actions.cancel')}
        </button>
      </div>
    </form>
  )
}

export default function InventoryTransferCreateForm(
  props: InventoryTransferCreateFormProps
): React.JSX.Element {
  return (
    <Content
      key={JSON.stringify([
        props.identityKey,
        props.source,
        props.productTarget,
        props.canLocal,
        props.canManage
      ])}
      {...props}
    />
  )
}
