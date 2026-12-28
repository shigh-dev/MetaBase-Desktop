// src/renderer/src/features/inventory/components/InventoryOpeningForm.tsx
import {
  Check,
  ChevronLeft,
  ChevronRight,
  PackagePlus,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  INVENTORY_OPENING_METHODS,
  MAX_OPENING_PRODUCTS,
  isInventoryOpeningOption,
  isInventoryOpeningBatchRequest,
  isMatchingOpeningBatch,
  parseOpeningQuantity,
  validOpeningQuantity
} from '../../../../../shared/contracts/inventory-opening'
import type {
  InventoryOpeningOption,
  InventoryOpeningOptionsRequest,
  InventoryOpeningOptionsResult,
  InventoryOpeningBatchResult, InventoryOpeningBatchRequest
} from '../../../../../shared/contracts/inventory-opening'
import type { StockCountRecord } from '../../../../../shared/contracts/stock-adjustments-counts'
import { findPresetUnit } from '../../../../../shared/contracts/product-presets'
import {
  inventoryRpc,
  inventoryErrorKey,
  inventoryUiButton,
  inventoryUiControl,
  useInventoryMutation,
  useInventoryPage
} from '../hooks/useInventoryResources'
import type { InventoryScope } from '../hooks/useInventoryResources'
import InventoryWorkflowFeedback from './InventoryWorkflowFeedback'

interface Props {
  readonly identityKey: string
  readonly scope: InventoryScope
  readonly canManage: boolean
  readonly initialSearch?: string
  readonly initialProductId?: string
  readonly onSaved: (record: StockCountRecord) => void
  readonly onCancel: () => void
}

interface Entry {
  readonly product: InventoryOpeningOption
  readonly quantity: string
}

function entryFromOption(product: InventoryOpeningOption): Entry {
  return { product, quantity: '' }
}

const labels = {
  fa: {
    title: 'ثبت یا افزودن موجودی',
    hint: 'فقط مقدار را وارد کنید؛ ارزش موجودی به‌صورت خودکار از قیمت مرجع خرید یا میانگین ارزش موجودی قبلی محاسبه می‌شود.',
    search: 'جستجوی نام یا کد جنس...',
    add: 'افزودن',
    remove: 'حذف',
    unit: 'واحد',
    quantity: 'مقدار افزوده‌شده',
    notes: 'توضیحات (اختیاری)',
    save: 'ذخیره موجودی',
    invalid: 'مقدار واردشده با واحد جنس سازگار نیست.',
    empty: 'جنس قابل ثبت پیدا نشد.',
    limit: 'حداکثر ۲۰ جنس در هر ثبت',
    selected: 'اجناس انتخاب‌شده',
    pending: 'ثبت انجام شد؛ اسناد در انتظار بررسی هستند.',
    done: 'تمام شد',
    formError: 'مقدار و توضیحات را بررسی کنید.'
  },

  ps: {
    title: 'د زېرمې ثبت یا زیاتول',
    hint: 'یوازې مقدار ولیکئ؛ د زېرمې ارزښت د پېرلو له مرجع بیې یا د پخوانۍ زېرمې له منځني ارزښت څخه محاسبه کېږي.',
    search: 'د جنس نوم یا کوډ ولټوئ...',
    add: 'زیاتول',
    remove: 'لرې کول',
    unit: 'واحد',
    quantity: 'زیاتېدونکی مقدار',
    notes: 'توضیحات (اختیاري)',
    save: 'زېرمه ثبتول',
    invalid: 'مقدار د جنس له واحد سره سمون نه لري.',
    empty: 'د ثبت وړ جنس ونه موندل شو.',
    limit: 'په هر ثبت کې تر ۲۰ توکو',
    selected: 'ټاکل شوي توکي',
    pending: 'ثبت ترسره شو؛ اسناد د کتنې په تمه دي.',
    done: 'بشپړ شو',
    formError: 'مقدار او توضیحات وګورئ.'
  },

  en: {
    title: 'Record or add stock',
    hint: 'Enter only the quantity. Stock value uses the purchase reference price or the verified average cost of existing stock.',
    search: 'Search by product name or code...',
    add: 'Add',
    remove: 'Remove',
    unit: 'Unit',
    quantity: 'Quantity to add',
    notes: 'Description (optional)',
    save: 'Save inventory',
    invalid: 'Enter a valid quantity for this unit.',
    empty: 'No eligible products found.',
    limit: 'Up to 20 products per entry',
    selected: 'Selected products',
    pending: 'Saved; documents are awaiting review.',
    done: 'Done',
    formError: 'Check the quantities and description.'
  }
} as const

function validQuantity(entry: Entry): boolean {
  const scaled = parseOpeningQuantity(
    entry.quantity,
    entry.product.quantityScale
  )

  return (
    scaled !== null &&
    validOpeningQuantity(
      scaled,
      entry.product.quantityScale,
      entry.product.fractional,
      entry.product.step === null ? null : BigInt(entry.product.step)
    )
  )
}

export default function InventoryOpeningForm({
  identityKey,
  scope,
  canManage,
  initialSearch = '',
  initialProductId,
  onSaved,
  onCancel
}: Props): React.JSX.Element {
  const { t, i18n } = useTranslation('inventory')

  const lang = i18n.language.startsWith('ps')
    ? 'ps'
    : i18n.language.startsWith('en')
      ? 'en'
      : 'fa'

  const text = labels[lang]
  const tenantId = identityKey.split(':')[0]

  const [search, setSearch] = useState(initialSearch)

  const [query, setQuery] = useState({
    search: initialSearch.trim(),
    page: 1
  })

  // One ID per open form, including retries after a lost response.
  const [operationId, setOperationId] = useState(() => crypto.randomUUID())
  const [attempt,setAttempt] = useState<InventoryOpeningBatchRequest|null>(null)
  const submissionLock = useRef(false)
  const [entries, setEntries] = useState<Entry[]>([])
  const [description, setDescription] = useState('')
  const [completion, setCompletion] = useState(false)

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
    InventoryOpeningOption,
    InventoryOpeningOptionsRequest
  >(
    identityKey,

    canManage && !completion
      ? {
          ...scope,
          ...query,
          pageSize: 20
        }
      : null,

    (request) =>
      inventoryRpc<InventoryOpeningOptionsResult>(
        INVENTORY_OPENING_METHODS.OPTIONS,
        request
      ),

    (row) => isInventoryOpeningOption(row, scope, tenantId),

    0,
    true
  )

  const eligibleItems = initialProductId ? picker.items.filter(item => item.id === initialProductId) : picker.items
  const pages = Math.max(1, Math.ceil(picker.total / 20))

  useEffect(() => {
    if (picker.loading || picker.error || search.trim() !== query.search) return

    if (query.page > pages) {
      setQuery((old) => ({ ...old, page: pages }))
    }

    if (
      prefilled.current ||
      !initialSearch.trim() ||
      query.search !== initialSearch.trim()
    )
      return

    prefilled.current = true

    const exact = picker.items.find(
      (item) => (!initialProductId || item.id === initialProductId) && item.code.toUpperCase() === initialSearch.trim().toUpperCase()
    )

    if (exact) {
      setEntries((old) =>
        old.some((row) => row.product.id === exact.id) ||
        old.length >= MAX_OPENING_PRODUCTS
          ? old
          : [...old, entryFromOption(exact)]
      )
    }
  }, [
    picker.loading,
    picker.error,
    picker.items,
    search,
    query,
    initialSearch,
    initialProductId,
    pages
  ])

  const unit = (product: InventoryOpeningOption) =>
    findPresetUnit(product.unitCode)?.names[lang] ?? product.unitName

  const disabled = !canManage || mutation.saving

  const ready = entries.length > 0 && entries.every(validQuantity)

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (disabled || (!attempt && !ready) || completion || submissionLock.current) return

    const input = attempt ?? {
      ...scope,
      operationId,
      description: description.trim() || null,

      items: entries.map(entry => ({
        productId: entry.product.id,
        unitId: entry.product.unitId,
        quantityScale: entry.product.quantityScale,
        quantity: entry.quantity.trim(), referencePrice: true as const
      }))
    }

    if (!isInventoryOpeningBatchRequest(input)) return
    submissionLock.current = true
    setAttempt(input)
    try {
      const result = await mutation.execute(async () => {
        if (!isInventoryOpeningBatchRequest(input)) {
          throw new Error('INVALID_FORM')
        }

        const response = await inventoryRpc<unknown>(
          INVENTORY_OPENING_METHODS.CREATE_BATCH,
          input
        )

        if (!isMatchingOpeningBatch(response, input, tenantId)) {
          throw new Error('INVALID_RESPONSE')
        }

        return response as InventoryOpeningBatchResult
      })

      if (!mounted.current) return

      if (result.items.every((item) => item.record.status === 'POSTED')) {
        onSaved(result.items[0].record)
      } else {
        setCompletion(true)
      }
    } catch (error: unknown) {
      if (mounted.current) {
        const key = inventoryErrorKey(error)
        // Specific validation failures reject the transaction; an unknown outcome keeps the original payload.
        if (['errors.PRODUCT_OPENING_CURRENCY_INVALID','errors.PRODUCT_OPENING_COST_INVALID',
          'errors.PRODUCT_OPENING_PERIOD_REQUIRED','errors.PRODUCT_OPENING_ACCOUNTS_REQUIRED','errors.INVALID_PAYLOAD'].includes(key)) {
          setAttempt(null)
          setOperationId(crypto.randomUUID())
        }
      }
    } finally { submissionLock.current = false }
  }

  if (completion) {
    return (
      <section className="mb-panel mb-pro-surface space-y-2.5 rounded-app-md border border-line bg-surface p-3">
        <h2 className="text-lg font-semibold flex flex-wrap items-center gap-2">
          <PackagePlus
            size={20}
            aria-hidden="true"
            className="text-content-secondary"
          />
          {text.title}
        </h2>

        <p role="status">{text.pending}</p>

        <button
          type="button"
          className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
          onClick={onCancel}
        >
          <Check size={16} aria-hidden="true" />
          {text.done}
        </button>
      </section>
    )
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="mb-panel mb-pro-surface space-y-2.5 rounded-app-md border border-line bg-surface p-3"
    >
      <h2 className="text-lg font-semibold flex flex-wrap items-center gap-2">
        <PackagePlus
          size={20}
          aria-hidden="true"
          className="text-content-secondary"
        />
        {text.title}
      </h2>

      <p className="text-xs text-content-secondary">{text.hint}</p>
      <fieldset disabled={disabled || !!attempt} className="space-y-3">
        <input
          type="search"
          className={inventoryUiControl}
          maxLength={120}
          value={search}
          readOnly={!!initialProductId}
          placeholder={text.search}
          aria-label={text.search}
          onChange={(event) => setSearch(event.target.value)}
        />

        <div
          className="rounded-app-md border border-line"
          aria-busy={picker.loading}
        >
          {picker.loading && (
            <p className="p-3 text-sm" role="status">
              {t('messages.loading')}
            </p>
          )}

          {picker.error && (
            <p className="p-3 text-sm text-danger" role="alert">
              {t(picker.error)}
            </p>
          )}

          {!picker.loading && !picker.error && !eligibleItems.length && (
            <p className="p-3 text-sm">{text.empty}</p>
          )}

          <div className="max-h-56 overflow-y-auto divide-y divide-line">
            {eligibleItems.map((product) => {
              const selected = entries.some(
                (row) => row.product.id === product.id
              )

              return (
                <div
                  key={product.id}
                  className="flex items-center justify-between gap-3 p-3"
                >
                  <div>
                    <p className="font-medium">{product.name}</p>

                    <bdi className="text-xs text-content-secondary">
                      {product.code}
                    </bdi>
                  </div>

                  <button
                    type="button"
                    className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                    disabled={
                      selected ||
                      entries.length >= MAX_OPENING_PRODUCTS ||
                      picker.loading ||
                      !!picker.error ||
                      search.trim() !== query.search
                    }
                    onClick={() => {
                      mutation.clearError()

                      setEntries((old) =>
                        old.some((row) => row.product.id === product.id) ||
                        old.length >= MAX_OPENING_PRODUCTS
                          ? old
                          : [...old, entryFromOption(product)]
                      )
                    }}
                  >
                    {!selected && <Plus size={16} aria-hidden="true" />}
                    {selected ? '✓' : text.add}
                  </button>
                </div>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 p-2">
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

            {(picker.error || mutation.error === 'errors.CONFLICT') && (
              <button
                type="button"
                className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                onClick={picker.refresh}
                aria-label={t('actions.refresh')}
                title={t('actions.refresh')}
              >
                <RefreshCw size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <p className="text-xs text-content-secondary">{t('openingFinancialPolicy')}</p>
        <h3 className="font-medium">
          {text.selected} ({entries.length})
        </h3>

        {entries.length >= MAX_OPENING_PRODUCTS && (
          <p className="text-xs text-content-secondary">{text.limit}</p>
        )}

        {entries.length > 0 && (
          <div className="mb-pro-table-scroll rounded-app-md border border-line">
            <table className="mb-pro-table text-start w-full min-w-[480px]" data-density="compact">
              <thead className="text-content-secondary bg-surface-secondary">
                <tr>
                  <th className="whitespace-nowrap px-3 py-2 text-start text-xs font-semibold text-content-secondary">
                    {t('fields.product')}
                  </th>

                  <th className="whitespace-nowrap px-3 py-2 text-start text-xs font-semibold text-content-secondary">
                    {text.unit}
                  </th>

                  <th className="whitespace-nowrap px-3 py-2 text-start text-xs font-semibold text-content-secondary">
                    {text.quantity}
                  </th>

                  <th className="whitespace-nowrap font-semibold text-xs px-3 py-2" />
                </tr>
              </thead>

              <tbody className="[&_tr:hover]:bg-surface-secondary/50 divide-y divide-line">
                {entries.map((entry) => (
                  <tr key={entry.product.id}>
                    <td className="px-3 py-2">
                      <p className="font-medium">{entry.product.name}</p>

                      <bdi className="text-xs text-content-secondary">
                        {entry.product.code}
                      </bdi>
                    </td>

                    <td className="px-3 py-2">{unit(entry.product)}</td>

                    <td className="px-3 py-2">
                      <input
                        className={inventoryUiControl}
                        dir="ltr"
                        inputMode="decimal"
                        maxLength={48}
                        placeholder="0"
                        required
                        aria-label={`${text.quantity}: ${entry.product.name}`}
                        aria-invalid={!!entry.quantity && !validQuantity(entry)}
                        value={entry.quantity}
                        onChange={(event) => {
                          mutation.clearError()

                          setEntries((old) =>
                            old.map((row) =>
                              row.product.id === entry.product.id
                                ? {
                                    ...row,
                                    quantity: event.target.value
                                  }
                                : row
                            )
                          )
                        }}
                      />

                      {!!entry.quantity && !validQuantity(entry) && (
                        <p className="mt-1 text-xs text-danger">
                          {text.invalid}
                        </p>
                      )}
                    </td>

                    <td className="px-3 py-2">
                      <button
                        type="button"
                        className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                        onClick={() => {
                          mutation.clearError()

                          setEntries((old) =>
                            old.filter(
                              (row) => row.product.id !== entry.product.id
                            )
                          )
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
        )}

        <label className="block text-sm">
          {text.notes}

          <input
            className={inventoryUiControl}
            maxLength={500}
            value={description}
            onChange={(event) => {
              mutation.clearError()
              setDescription(event.target.value)
            }}
          />
        </label>
      </fieldset>

      {attempt && !mutation.saving && <p role="status" className="text-xs text-content-secondary">{t('openingRetrySame')}</p>}
      <InventoryWorkflowFeedback
        saving={mutation.saving}
        error={mutation.error === 'errors.invalidForm' ? null : mutation.error}
      />

      {mutation.error === 'errors.invalidForm' && (
        <p role="alert" className="text-sm text-danger">
          {text.formError}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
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
          disabled={disabled || (!attempt && !ready)}
        >
          <Save size={16} aria-hidden="true" />
          {attempt ? t('actions.retry') : text.save}
        </button>
      </div>
    </form>
  )
}
