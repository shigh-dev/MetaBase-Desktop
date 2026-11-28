// src/renderer/src/features/pricing/components/PriceWorkbenchEntries.tsx

import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'

import { ChevronLeft, ChevronRight, Pencil, RefreshCw, Save, Tag } from 'lucide-react'

import { useTranslation } from 'react-i18next'

import type { ProductRecord } from '../../../../../shared/contracts/products'

import type { ProductUnitRecord } from '../../../../../shared/contracts/product-details'

import type { ProductVariantRecord } from '../../../../../shared/contracts/product-variants'

import type { PriceListRecord, PriceListItemRecord } from '../../../../../shared/contracts/pricing'

import { isRegisterPriceItemRequest } from '../../../../../shared/contracts/price-item-entry'

import {
  decimalToScaled,
  scaledToDecimal,
  isExpectedPriceItem,
  priceItemsApi
} from '../hooks/usePriceItems'

import { usePriceListMutation } from '../hooks/usePriceLists'

import { readPricingPage, usePricingRead } from '../hooks/usePricingRead'

import PriceListItemForm from './PriceListItemForm'

interface Props {
  readonly identityKey: string
  readonly priceList: PriceListRecord
  readonly product: ProductRecord
  readonly variant: ProductVariantRecord | null
  readonly unit: ProductUnitRecord | null
  readonly canManage: boolean
  readonly referencesReady: boolean
  readonly onChanged: () => void
  readonly onBusyChange: (busy: boolean) => void
}

const pageSize = 10

const buttonClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line px-3 text-xs font-medium text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40'

const primaryClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40'

function EditDialog({
  identityKey,
  priceList,
  row,
  canManage,
  onSaved,
  onCancel
}: {
  identityKey: string
  priceList: PriceListRecord
  row: PriceListItemRecord
  canManage: boolean
  onSaved: (row: PriceListItemRecord) => void
  onCancel: () => void
}): React.JSX.Element {
  const { t } = useTranslation('pricing')

  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const element = dialog.current

    if (!element) return

    if (!element.open) element.showModal()

    return () => {
      if (element.open) element.close()
    }
  }, [])

  return (
    <dialog
      ref={dialog}
      onCancel={(event) => event.preventDefault()}
      aria-labelledby="workbench-price-edit-title"
      className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100%_-_2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-line bg-surface p-0 text-content shadow-2xl backdrop:bg-black/40"
    >
      <header className="border-b border-line p-5">
        <h2 id="workbench-price-edit-title" className="text-lg font-semibold">
          {t('actions.edit')} — {row.productName}
        </h2>
      </header>

      <div className="p-5">
        <PriceListItemForm
          initial={row}
          priceList={priceList}
          identityKey={identityKey}
          canManage={canManage}
          onSaved={onSaved}
          onCancel={onCancel}
        />
      </div>
    </dialog>
  )
}

export default function PriceWorkbenchEntries({
  identityKey,
  priceList,
  product,
  variant,
  unit,
  canManage,
  referencesReady,
  onChanged,
  onBusyChange
}: Props): React.JSX.Element {
  const { t, i18n } = useTranslation('pricing')

  const [page, setPage] = useState(1)
  const [amount, setAmount] = useState('')
  const [editor, setEditor] = useState<PriceListItemRecord | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const mutation = usePriceListMutation()

  const mounted = useRef(false)
  const lock = useRef(false)

  const busyCallback = useRef(onBusyChange)
  busyCallback.current = onBusyChange

  useEffect(() => {
    mounted.current = true

    return () => {
      mounted.current = false
      busyCallback.current(false)
    }
  }, [])

  const key = JSON.stringify([
    identityKey,
    priceList.tenantId,
    priceList.id,
    priceList.version,
    product.id,
    page
  ])

  const entries = usePricingRead(key, async () =>
    readPricingPage(
      await priceItemsApi.list({
        priceListId: priceList.id,
        productId: product.id,
        page,
        pageSize,
        status: 'ALL'
      }),
      page,
      pageSize,

      (row): row is PriceListItemRecord =>
        isExpectedPriceItem(row, priceList.tenantId, priceList.id) &&
        row.productId === product.id &&
        row.currencyCode === priceList.currencyCode
    )
  )

  const rows = entries.value?.items ?? []
  const total = entries.value?.total ?? 0

  const pages = Math.max(1, Math.ceil(total / pageSize))

  useEffect(() => {
    if (
      entries.value &&
      !entries.loading &&
      !entries.refreshing &&
      !entries.error &&
      page > pages
    ) {
      setPage(pages)
    }
  }, [entries.value, entries.loading, entries.refreshing, entries.error, page, pages])

  const language = i18n.language.startsWith('en')
    ? 'en'
    : i18n.language.startsWith('ps')
      ? 'ps'
      : 'fa'

  const labels = {
    fa: {
      empty: 'برای این جنس در لیست انتخابی هنوز قیمتی ثبت نشده است.',
      quick: 'ثبت سریع قیمت',
      hint: 'اگر قیمت فعال قبلی وجود دارد، همان قیمت را ویرایش کنید.',
      noUnit: 'ابتدا واحد پیش‌فرض معتبر و نوع جنس را مشخص کنید.',
      conflict: 'قیمت مشابه موجود است یا اطلاعات تغییر کرده‌اند. اطلاعات را تازه‌سازی کنید.',
      period: 'دوره اعتبار'
    },
    ps: {
      empty: 'په ټاکل شوي لېست کې د دې جنس بیه لا نه ده ثبت شوې.',
      quick: 'د بیې چټک ثبت',
      hint: 'که فعاله بیه موجوده وي، هماغه بیه سمه کړئ.',
      noUnit: 'لومړی معتبر اصلي واحد او د جنس ډول وټاکئ.',
      conflict: 'ورته بیه شته یا معلومات بدل شوي دي. معلومات نوي کړئ.',
      period: 'د اعتبار موده'
    },
    en: {
      empty: 'No price entries exist for this product in the selected list.',
      quick: 'Quick price entry',
      hint: 'If an active price already exists, edit that entry instead.',
      noUnit: 'Select a valid default unit and product variant first.',
      conflict: 'A matching price may exist, or the data has changed. Refresh the records.',
      period: 'Validity period'
    }
  }[language]

  const Previous = language === 'en' ? ChevronLeft : ChevronRight

  const Next = language === 'en' ? ChevronRight : ChevronLeft

  const blocked =
    entries.loading ||
    entries.refreshing ||
    Boolean(entries.error) ||
    mutation.saving ||
    editor !== null

  const canWrite = canManage && !priceList.isSystemProtected && priceList.status === 'ACTIVE'

  const scaled = decimalToScaled(amount, priceList.unitPriceScale)

  const canRegister =
    canWrite &&
    !blocked &&
    referencesReady &&
    unit !== null &&
    (!product.hasVariants || variant !== null) &&
    scaled !== null &&
    BigInt(scaled) > 0n

  function completed(): void {
    setAmount('')
    setEditor(null)
    setNotice('messages.saved')
    entries.refresh()
    onChanged()
  }

  async function register(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (!canRegister || !unit || scaled === null || lock.current) {
      return
    }

    const request = {
      priceListId: priceList.id,
      priceListVersion: priceList.version,
      productId: product.id,
      productVariantId: variant?.id ?? null,
      productUnitId: unit.id,
      productUnitVersion: unit.version,
      unitPriceScaled: scaled
    }

    if (!isRegisterPriceItemRequest(request)) return

    lock.current = true
    onBusyChange(true)
    setNotice(null)

    try {
      await mutation.execute(async () => {
        const result = await priceItemsApi.register(request)

        if (
          !isExpectedPriceItem(result, priceList.tenantId, priceList.id) ||
          result.productId !== product.id ||
          result.productVariantId !== request.productVariantId ||
          result.unitId !== unit.unitId ||
          result.unitOwnerKey !== unit.unitOwnerKey ||
          result.currencyCode !== priceList.currencyCode ||
          result.unitPriceScale !== priceList.unitPriceScale ||
          result.unitPriceScaled !== scaled ||
          result.status !== 'ACTIVE'
        ) {
          throw new Error('INVALID_REQUEST')
        }

        return result
      })

      if (mounted.current) completed()
    } catch {
      if (mounted.current) entries.refresh()
    } finally {
      lock.current = false

      if (mounted.current) {
        onBusyChange(false)
      }
    }
  }

  function openEdit(row: PriceListItemRecord): void {
    if (
      !canWrite ||
      blocked ||
      lock.current ||
      row.status === 'ARCHIVED' ||
      row.status === 'SUPERSEDED'
    )
      return

    setNotice(null)
    mutation.clearError()
    setEditor(row)
    onBusyChange(true)
  }

  function closeEditor(): void {
    setEditor(null)
    onBusyChange(false)
  }

  const error = mutation.error ?? entries.error

  return (
    <section
      aria-busy={entries.loading || entries.refreshing || mutation.saving}
      className="space-y-4 rounded-2xl border border-line bg-surface p-4 sm:p-5"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-content">
            <Tag size={19} aria-hidden="true" />
            {t('sections.items')}
          </h2>

          <p className="mt-2 text-xs text-content-secondary">
            {priceList.name} · <bdi>{priceList.currencyCode}</bdi>
          </p>
        </div>

        <button
          type="button"
          disabled={entries.loading || entries.refreshing || mutation.saving || editor !== null}
          onClick={() => {
            mutation.clearError()
            setNotice(null)
            entries.refresh()
          }}
          className={buttonClass}
        >
          <RefreshCw
            size={15}
            className={entries.refreshing ? 'animate-spin' : ''}
            aria-hidden="true"
          />

          {t('actions.refresh')}
        </button>
      </header>

      <div className="min-h-5 text-xs" aria-live="polite">
        {error ? (
          <p role="alert" className="text-danger">
            {error === 'errors.conflict' ? labels.conflict : t(error)}
          </p>
        ) : notice ? (
          <p className="font-medium text-emerald-600 dark:text-emerald-300">{t(notice)}</p>
        ) : null}
      </div>

      {canWrite && (
        <form
          onSubmit={(event) => void register(event)}
          className="space-y-3 rounded-xl border border-line bg-surface-secondary/40 p-4"
        >
          <h3 className="text-sm font-semibold text-content">{labels.quick}</h3>

          <p className="text-xs leading-6 text-content-secondary">{labels.hint}</p>

          {!unit || !referencesReady ? (
            <p className="text-xs text-content-secondary">{labels.noUnit}</p>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <label className="block min-w-40 flex-1">
                <span className="mb-2 block text-xs font-semibold text-content-secondary">
                  {t('fields.unitPrice')} · {unit.unitName}
                </span>

                <div className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 focus-within:outline-2 focus-within:outline-brand">
                  <input
                    type="text"
                    dir="ltr"
                    inputMode="decimal"
                    maxLength={48}
                    value={amount}
                    disabled={blocked}
                    placeholder="0.00"
                    onChange={(event) => {
                      setAmount(event.target.value)
                      setNotice(null)
                      mutation.clearError()
                    }}
                    className="min-h-11 w-full min-w-0 bg-transparent text-base font-semibold tabular-nums text-content outline-none"
                  />

                  <bdi className="text-xs text-content-secondary">{priceList.currencyCode}</bdi>
                </div>
              </label>

              <button type="submit" disabled={!canRegister} className={primaryClass}>
                <Save size={16} aria-hidden="true" />
                {t(mutation.saving ? 'actions.saving' : 'actions.save')}
              </button>
            </div>
          )}
        </form>
      )}

      <div className="min-h-24 space-y-2">
        {entries.loading ? (
          <p role="status" className="py-8 text-center text-sm text-content-secondary">
            {t('table.loading')}
          </p>
        ) : rows.length === 0 && !entries.error ? (
          <p className="py-8 text-center text-sm text-content-secondary">{labels.empty}</p>
        ) : (
          rows.map((row) => (
            <article
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line p-3"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-content">
                  {row.unitName}
                  {row.variantName ? ` · ${row.variantName}` : ''}
                </p>

                <p className="mt-1 text-xs text-content-secondary">
                  {t(`statuses.${row.status}`)}
                  {' · '}
                  {labels.period}:{' '}
                  <bdi>
                    {row.effectiveFrom.slice(0, 10)}
                    {' — '}
                    {row.effectiveUntil?.slice(0, 10) ?? '—'}
                  </bdi>
                </p>

                {BigInt(row.minimumQuantityScaled) > 0n && (
                  <p className="mt-1 text-xs text-content-secondary">
                    {t('fields.minimumQuantity')}:{' '}
                    <bdi>{scaledToDecimal(row.minimumQuantityScaled, row.quantityScale)}</bdi>
                  </p>
                )}
              </div>

              <bdi className="font-semibold tabular-nums text-content">
                {scaledToDecimal(row.unitPriceScaled, row.unitPriceScale)} {row.currencyCode}
              </bdi>

              {canWrite && row.status !== 'ARCHIVED' && row.status !== 'SUPERSEDED' && (
                <button
                  type="button"
                  disabled={blocked}
                  onClick={() => openEdit(row)}
                  className={buttonClass}
                >
                  <Pencil size={14} aria-hidden="true" />
                  {t('actions.edit')}
                </button>
              )}
            </article>
          ))
        )}
      </div>

      <footer className="flex items-center justify-between gap-3 border-t border-line pt-3">
        <span className="text-xs text-content-secondary">{t('table.pageOf', { page, pages })}</span>

        <div className="flex gap-2">
          <button
            type="button"
            disabled={blocked || page <= 1}
            onClick={() => setPage((value) => value - 1)}
            aria-label={t('table.previous')}
            className={buttonClass}
          >
            <Previous size={15} aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={blocked || page >= pages}
            onClick={() => setPage((value) => value + 1)}
            aria-label={t('table.next')}
            className={buttonClass}
          >
            <Next size={15} aria-hidden="true" />
          </button>
        </div>
      </footer>

      {editor && canWrite && (
        <EditDialog
          key={`${editor.id}:${editor.version}`}
          identityKey={identityKey}
          priceList={priceList}
          row={editor}
          canManage={canWrite}
          onCancel={closeEditor}
          onSaved={(saved) => {
            if (
              !isExpectedPriceItem(saved, priceList.tenantId, priceList.id) ||
              saved.id !== editor.id ||
              saved.productId !== product.id
            )
              return

            completed()
            onBusyChange(false)
          }}
        />
      )}
    </section>
  )
}
