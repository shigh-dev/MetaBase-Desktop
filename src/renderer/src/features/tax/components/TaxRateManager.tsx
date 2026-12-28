// src/renderer/src/features/tax/components/TaxRateManager.tsx
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Percent, Plus, Pencil, RefreshCw, Save, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  TAX_RATE_STATUSES,
  isTaxCategoryId,
  isCreateTaxRateRequest,
  isUpdateTaxRateRequest
} from '../../../../../shared/contracts/tax'

import type {
  TaxRateDetailRecord,
  TaxRateStatus,
  TaxRateValues,
  TaxRateCalculation,
  TaxableBaseType,
  TaxRateRuleOption
} from '../../../../../shared/contracts/tax'

import { MONEY_ROUNDING_MODES } from '../../../../../shared/contracts/money'
import { normalizeMoneyDigits } from '../../../../../shared/contracts/money-input'
import { percentageToRatio, ratioToPercentage } from '../../../../../shared/contracts/tax-entry'
import { taxApi, taxErrorKey, useTaxRates, isScopedTaxRecord } from '../hooks/useTax'

const input =
  'min-h-10 w-full rounded-app-md border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const label = 'mb-2 block text-xs font-semibold text-content-secondary'
const button =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-sm border border-line px-3 py-2 text-xs font-medium text-content hover:bg-surface-secondary disabled:opacity-40'
const primary =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand hover:opacity-90 disabled:opacity-40'

type Editor = { kind: 'create' } | { kind: 'edit'; row: TaxRateDetailRecord } | null

interface Props {
  identityKey: string
  canManage: boolean
}

interface RulePage {
  key: string
  items: readonly TaxRateRuleOption[]
  total: number
  error: string | null
}

const text = (value: string): string | null => value.trim() || null

function datetimeLocal(value: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  return Number.isFinite(date.getTime())
    ? new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
    : ''
}

function datetimeIso(value: string): string | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString() : null
}

function blank(): TaxRateValues {
  return {
    taxRuleId: '',
    rateKey: 'STANDARD',
    name: null,
    description: null,
    calculation: 'PERCENTAGE',
    taxableBase: 'NET_AMOUNT',
    rateNumerator: null,
    rateDenominator: null,
    fixedAmountMinor: null,
    fixedCurrencyCode: null,
    fixedQuantityScale: null,
    roundingMode: 'HALF_UP',
    roundPerLine: true,
    minimumTaxableBaseMinor: null,
    maximumTaxableBaseMinor: null,
    effectiveFrom: new Date().toISOString(),
    effectiveUntil: null,
    legalReference: null,
    sourceReference: null,
    sourceDocumentVersion: null
  }
}

function fromRecord(row: TaxRateDetailRecord): TaxRateValues {
  return {
    taxRuleId: row.taxRuleId,
    rateKey: row.rateKey,
    name: row.name,
    description: row.description,
    calculation: row.calculation,
    taxableBase: row.taxableBase,
    rateNumerator: row.rateNumerator,
    rateDenominator: row.rateDenominator,
    fixedAmountMinor: row.fixedAmountMinor,
    fixedCurrencyCode: row.fixedCurrencyCode,
    fixedQuantityScale: row.fixedQuantityScale,
    roundingMode: row.roundingMode,
    roundPerLine: row.roundPerLine,
    minimumTaxableBaseMinor: row.minimumTaxableBaseMinor,
    maximumTaxableBaseMinor: row.maximumTaxableBaseMinor,
    effectiveFrom: row.effectiveFrom,
    effectiveUntil: row.effectiveUntil,
    legalReference: row.legalReference,
    sourceReference: row.sourceReference,
    sourceDocumentVersion: row.sourceDocumentVersion
  }
}

function nextStatuses(status: TaxRateStatus): readonly TaxRateStatus[] {
  const transitions: Record<TaxRateStatus, readonly TaxRateStatus[]> = {
    DRAFT: ['APPROVED'],
    APPROVED: ['ACTIVE', 'REVOKED'],
    ACTIVE: ['SUSPENDED', 'EXPIRED', 'SUPERSEDED', 'REVOKED'],
    SUSPENDED: ['ACTIVE', 'EXPIRED', 'REVOKED'],
    EXPIRED: [],
    SUPERSEDED: [],
    REVOKED: []
  }

  return transitions[status]
}

function localizedLabels(language: string) {
  return {
    fa: {
      percentage: 'درصد مالیات',
      advanced: 'تنظیمات تخصصی',
      saveDraft: 'ذخیره پیش‌نویس',
      chooseRule: 'قانون مالیاتی را انتخاب کنید',
      draftHelp: 'نرخ پس از ثبت نیازمند تأیید و فعال‌سازی است.',
      exactRatio: 'نسبت دقیق قبلی حفظ می‌شود؛ برای تعیین درصد جدید، مبلغ را وارد کنید.',
      keyHelp:
        'برای نسخه جدید یک نرخ موجود، همان کد نرخ قبلی را استفاده کنید. کدهای متفاوت ممکن است به‌عنوان اجزای جداگانه مالیات محاسبه شوند.',
      fixedHelp: 'تنظیم تخصصی نرخ ثابت؛ مبلغ در واحد خرد ارز ذخیره می‌شود.'
    },
    ps: {
      percentage: 'د مالیې سلنه',
      advanced: 'تخصصي تنظیمات',
      saveDraft: 'مسوده خوندي کړئ',
      chooseRule: 'د مالیې قانون وټاکئ',
      draftHelp: 'نرخ له ثبت وروسته تایید او فعالولو ته اړتیا لري.',
      exactRatio: 'پخوانی دقیق نسبت ساتل کېږي؛ د نوې سلنې لپاره عدد ولیکئ.',
      keyHelp:
        'د موجود نرخ نوې نسخې لپاره پخوانی کوډ وکاروئ. بېلابېل کوډونه د مالیې جلا برخې کېدای شي.',
      fixedHelp: 'د ثابت نرخ تخصصي تنظیم؛ مبلغ د اسعارو په کوچني واحد کې ساتل کېږي.'
    },
    en: {
      percentage: 'Tax percentage',
      advanced: 'Advanced settings',
      saveDraft: 'Save draft',
      chooseRule: 'Select a tax rule',
      draftHelp: 'A saved rate must be approved and activated.',
      exactRatio: 'The original exact ratio is preserved. Enter a percentage to replace it.',
      keyHelp:
        'Reuse the previous rate key when creating a new version of a rate. Different keys may be calculated as separate tax components.',
      fixedHelp: 'Advanced fixed-rate configuration; the amount is stored in currency minor units.'
    }
  }[language.startsWith('en') ? 'en' : language.startsWith('ps') ? 'ps' : 'fa']
}

function displayRate(row: TaxRateDetailRecord): string {
  if (row.calculation === 'PERCENTAGE') {
    const percent = ratioToPercentage(row.rateNumerator, row.rateDenominator)

    return percent !== null
      ? `${percent}%`
      : `(${row.rateNumerator ?? '—'}/${row.rateDenominator ?? '—'}) × 100%`
  }

  return `${row.fixedAmountMinor ?? '—'} ${row.fixedCurrencyCode ?? ''} / 10^${row.fixedQuantityScale ?? 0}`
}

function RateEditor({
  editor,
  identityKey,
  onCancel,
  onSaved
}: {
  editor: NonNullable<Editor>
  identityKey: string
  onCancel: () => void
  onSaved: () => void
}): React.JSX.Element {
  const { t, i18n } = useTranslation('tax')
  const labels = localizedLabels(i18n.language)
  const tenantId = identityKey.split(':')[0]
  const original = editor.kind === 'edit' ? editor.row : null

  const [values, setValues] = useState<TaxRateValues>(() =>
    original ? fromRecord(original) : blank()
  )

  const [percent, setPercent] = useState(() =>
    original ? (ratioToPercentage(original.rateNumerator, original.rateDenominator) ?? '') : ''
  )

  const [percentChanged, setPercentChanged] = useState(false)
  const [start, setStart] = useState(() => datetimeLocal(values.effectiveFrom))
  const [end, setEnd] = useState(() => datetimeLocal(values.effectiveUntil))
  const [startChanged, setStartChanged] = useState(false)
  const [endChanged, setEndChanged] = useState(false)

  const [rule, setRule] = useState<TaxRateRuleOption | null>(null)
  const [ruleSearch, setRuleSearch] = useState('')
  const [rulePage, setRulePage] = useState(1)
  const [ruleRevision, setRuleRevision] = useState(0)
  const [options, setOptions] = useState<RulePage | null>(null)

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const lock = useRef(false)
  const mounted = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null)

  const optionKey = JSON.stringify([identityKey, ruleSearch.trim(), rulePage, ruleRevision])

  const currentKey = useRef(optionKey)
  currentKey.current = optionKey

  useEffect(() => {
    mounted.current = true
    const element = dialog.current
    if (element && !element.open) element.showModal()

    return () => {
      mounted.current = false
      if (element?.open) element.close()
    }
  }, [])

  useEffect(() => {
    if (original || rule) return

    let cancelled = false

    const current = (): boolean => !cancelled && currentKey.current === optionKey

    const timer = window.setTimeout(() => {
      void taxApi.rates
        .ruleOptions({
          page: rulePage,
          pageSize: 20,
          search: ruleSearch.trim()
        })
        .then((result) => {
          if (!current()) return

          if (
            !result ||
            !Array.isArray(result.items) ||
            result.page !== rulePage ||
            result.pageSize !== 20 ||
            result.items.length > 20 ||
            !Number.isSafeInteger(result.total) ||
            result.total < 0 ||
            !result.items.every(
              (row) =>
                row &&
                isTaxCategoryId(row.id) &&
                typeof row.name === 'string' &&
                typeof row.code === 'string' &&
                typeof row.taxCategoryName === 'string' &&
                ['DRAFT', 'ACTIVE', 'SUSPENDED'].includes(row.status) &&
                Number.isFinite(Date.parse(row.effectiveFrom)) &&
                (row.effectiveUntil === null || Number.isFinite(Date.parse(row.effectiveUntil)))
            )
          )
            throw new Error('INVALID_TAX_RESPONSE')

          setOptions({
            key: optionKey,
            items: result.items,
            total: result.total,
            error: null
          })

          const pages = Math.max(1, Math.ceil(result.total / 20))
          if (rulePage > pages) setRulePage(pages)
        })
        .catch((caught: unknown) => {
          if (current())
            setOptions({
              key: optionKey,
              items: [],
              total: 0,
              error: taxErrorKey(caught)
            })
        })
    }, 250)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [original, rule, optionKey, ruleSearch, rulePage])

  const currentOptions = options?.key === optionKey ? options : null
  const ruleLoading = !original && !rule && currentOptions === null
  const rulePages = Math.max(1, Math.ceil((currentOptions?.total ?? 0) / 20))

  function set<K extends keyof TaxRateValues>(field: K, value: TaxRateValues[K]): void {
    setValues((old) => ({ ...old, [field]: value }))
    setError(null)
  }

  function chooseRule(selected: TaxRateRuleOption): void {
    if (saving || !currentOptions?.items.some((row) => row.id === selected.id)) return

    const now = Date.now()
    const from = new Date(Math.max(now, Date.parse(selected.effectiveFrom))).toISOString()

    setRule(selected)
    setValues((old) => ({
      ...old,
      taxRuleId: selected.id,
      effectiveFrom: from,
      effectiveUntil: selected.effectiveUntil
    }))

    setStart(datetimeLocal(from))
    setEnd(datetimeLocal(selected.effectiveUntil))
    setStartChanged(false)
    setEndChanged(false)
    setError(null)
  }

  function changeCalculation(calculation: TaxRateCalculation): void {
    setValues((old) => ({
      ...old,
      calculation,
      taxableBase: calculation === 'PERCENTAGE' ? 'NET_AMOUNT' : 'QUANTITY',
      rateNumerator: null,
      rateDenominator: null,
      fixedAmountMinor: calculation === 'FIXED_PER_UNIT' ? '' : null,
      fixedCurrencyCode: calculation === 'FIXED_PER_UNIT' ? '' : null,
      fixedQuantityScale: calculation === 'FIXED_PER_UNIT' ? 6 : null
    }))

    setPercent('')
    setPercentChanged(true)
    setError(null)
  }

  const preserveRatio =
    original?.calculation === 'PERCENTAGE' && values.calculation === 'PERCENTAGE' && !percentChanged

  const ratio = preserveRatio
    ? {
        rateNumerator: original.rateNumerator,
        rateDenominator: original.rateDenominator
      }
    : percentageToRatio(percent)

  const canSubmit =
    !saving &&
    Boolean(values.taxRuleId) &&
    Boolean(start) &&
    (values.calculation === 'FIXED_PER_UNIT' || ratio !== null)

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!canSubmit || lock.current) return

    setError(null)

    const from = startChanged ? datetimeIso(start) : values.effectiveFrom
    const until = endChanged ? datetimeIso(end) : values.effectiveUntil

    if (!from || (end && !until) || (until && Date.parse(until) <= Date.parse(from))) {
      setError('errors.invalidPeriod')
      return
    }

    if (
      rule &&
      (Date.parse(from) < Date.parse(rule.effectiveFrom) ||
        (rule.effectiveUntil !== null &&
          (until === null || Date.parse(until) > Date.parse(rule.effectiveUntil))))
    ) {
      setError('errors.invalidPeriod')
      return
    }

    const request: TaxRateValues = {
      ...values,
      rateKey: values.rateKey.trim().toUpperCase(),
      name: text(values.name ?? ''),
      description: text(values.description ?? ''),
      rateNumerator: values.calculation === 'PERCENTAGE' ? (ratio?.rateNumerator ?? null) : null,
      rateDenominator:
        values.calculation === 'PERCENTAGE' ? (ratio?.rateDenominator ?? null) : null,
      fixedCurrencyCode:
        values.fixedCurrencyCode === null ? null : values.fixedCurrencyCode.trim().toUpperCase(),
      legalReference: text(values.legalReference ?? ''),
      sourceReference: text(values.sourceReference ?? ''),
      sourceDocumentVersion: text(values.sourceDocumentVersion ?? ''),
      effectiveFrom: from,
      effectiveUntil: until
    }

    const update = original ? { ...request, rateId: original.id, version: original.version } : null

    if (update ? !isUpdateTaxRateRequest(update) : !isCreateTaxRateRequest(request)) {
      setError('errors.invalidRate')
      return
    }

    lock.current = true
    setSaving(true)

    try {
      const result = update ? await taxApi.rates.update(update) : await taxApi.rates.create(request)

      if (
        !isScopedTaxRecord(result, tenantId) ||
        result.taxRuleId !== request.taxRuleId ||
        result.status !== 'DRAFT' ||
        result.rateKey !== request.rateKey ||
        (original && (result.id !== original.id || result.version !== original.version + 1))
      )
        throw new Error('INVALID_TAX_RESPONSE')

      if (mounted.current) onSaved()
    } catch (caught: unknown) {
      if (mounted.current) setError(taxErrorKey(caught))
    } finally {
      lock.current = false
      if (mounted.current) setSaving(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      onCancel={(event) => event.preventDefault()}
      aria-labelledby="tax-rate-editor-title"
      className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100%_-_2rem)] max-w-2xl overflow-y-auto rounded-app-lg border border-line bg-surface p-0 text-content shadow-2xl backdrop:bg-black/40"
    >
      <header className="flex items-center gap-3 border-b border-line p-3">
        <div className="flex size-10 items-center justify-center rounded-app-md bg-brand-soft text-brand">
          <Percent size={20} aria-hidden="true" />
        </div>
        <h3 id="tax-rate-editor-title" className="text-lg font-semibold">
          {t(original ? 'actions.edit' : 'rateFields.newRate')}
        </h3>
      </header>

      <form onSubmit={(event) => void submit(event)} className="space-y-3 p-4">
        <fieldset disabled={saving} className="space-y-3 disabled:opacity-70">
          <div>
            <span className={label}>{t('fields.taxRule')} *</span>

            {original || rule ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-app-md border border-line p-3">
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold">
                    {original?.taxRuleName ?? rule?.name}
                  </p>
                  <bdi className="text-xs text-content-secondary">
                    {original?.taxRuleCode ?? rule?.code}
                  </bdi>
                </div>
                {!original && (
                  <button
                    type="button"
                    className={button}
                    onClick={() => {
                      setRule(null)
                      set('taxRuleId', '')
                      setRuleRevision((value) => value + 1)
                    }}
                  >
                    {t('actions.clear')}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <input
                  type="search"
                  maxLength={120}
                  value={ruleSearch}
                  aria-label={labels.chooseRule}
                  placeholder={labels.chooseRule}
                  className={input}
                  onChange={(event) => {
                    setRuleSearch(event.target.value)
                    setRulePage(1)
                  }}
                />

                <div className="max-h-52 min-h-20 space-y-1 overflow-y-auto rounded-app-md border border-line p-2">
                  {ruleLoading ? (
                    <p role="status" className="p-4 text-xs text-content-secondary">
                      {t('table.loading')}
                    </p>
                  ) : currentOptions?.error ? (
                    <div className="p-3">
                      <p role="alert" className="text-xs text-danger">
                        {t(currentOptions.error)}
                      </p>
                      <button
                        type="button"
                        onClick={() => setRuleRevision((value) => value + 1)}
                        className={`${button} mt-2`}
                      >
                        {t('actions.retry')}
                      </button>
                    </div>
                  ) : currentOptions?.items.length === 0 ? (
                    <p className="p-4 text-xs text-content-secondary">
                      {t(ruleSearch.trim() ? 'table.empty' : 'messages.noRulesYet')}
                    </p>
                  ) : (
                    currentOptions?.items.map((row) => (
                      <button
                        key={row.id}
                        type="button"
                        onClick={() => chooseRule(row)}
                        className="block w-full rounded-app-sm px-3 py-2 text-start hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand"
                      >
                        <span className="block text-sm font-medium">{row.name}</span>
                        <span className="block text-xs text-content-secondary">
                          {row.code} · {row.taxCategoryName} · {t(`statuses.${row.status}`)}
                        </span>
                      </button>
                    ))
                  )}
                </div>

                {rulePages > 1 && (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      disabled={ruleLoading || rulePage <= 1}
                      className={button}
                      onClick={() => setRulePage((page) => page - 1)}
                    >
                      {t('table.previous')}
                    </button>
                    <span>
                      {rulePage} / {rulePages}
                    </span>
                    <button
                      type="button"
                      disabled={ruleLoading || rulePage >= rulePages}
                      className={button}
                      onClick={() => setRulePage((page) => page + 1)}
                    >
                      {t('table.next')}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {values.calculation === 'PERCENTAGE' ? (
            <label className="block">
              <span className={label}>{labels.percentage} *</span>
              <div className="flex items-center gap-3 rounded-app-md border border-line bg-surface px-3 focus-within:outline-2 focus-within:outline-brand">
                <input
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  maxLength={48}
                  required={!preserveRatio}
                  value={percent}
                  placeholder="0.00"
                  onChange={(event) => {
                    setPercent(event.target.value)
                    setPercentChanged(true)
                    setError(null)
                  }}
                  className="min-h-10 w-full min-w-0 bg-transparent text-xl font-semibold tabular-nums outline-none"
                />
                <Percent size={18} className="text-content-secondary" aria-hidden="true" />
              </div>

              {preserveRatio && percent === '' && (
                <p className="mt-2 text-xs leading-5 text-content-secondary">
                  {labels.exactRatio} ({original?.rateNumerator}/{original?.rateDenominator})
                </p>
              )}

              {!preserveRatio && percent !== '' && ratio === null && (
                <p className="mt-2 text-xs text-danger">{t('errors.invalidRate')}</p>
              )}
            </label>
          ) : (
            <p className="rounded-app-md border border-line p-3 text-xs text-content-secondary">
              {labels.fixedHelp}
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className={label}>{t('fields.effectiveFrom')} *</span>
              <input
                type="datetime-local"
                required
                value={start}
                className={input}
                onChange={(event) => {
                  setStart(event.target.value)
                  setStartChanged(true)
                }}
              />
            </label>

            <label className="block">
              <span className={label}>{t('fields.effectiveUntil')}</span>
              <input
                type="datetime-local"
                value={end}
                className={input}
                onChange={(event) => {
                  setEnd(event.target.value)
                  setEndChanged(true)
                }}
              />
            </label>
          </div>

          <label className="block">
            <span className={label}>{t('fields.legalReference')}</span>
            <input
              maxLength={1000}
              className={input}
              value={values.legalReference ?? ''}
              onChange={(event) => set('legalReference', event.target.value)}
            />
          </label>

          <details
            className="rounded-app-md border border-line p-3"
            open={values.calculation === 'FIXED_PER_UNIT' ? true : undefined}
          >
            <summary className="cursor-pointer text-sm font-medium">{labels.advanced}</summary>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className={label}>{t('rateFields.rateKey')}</span>
                <input
                  required
                  maxLength={40}
                  dir="ltr"
                  className={input}
                  value={values.rateKey}
                  onChange={(event) => set('rateKey', event.target.value.toUpperCase())}
                />
              </label>

              <label className="block">
                <span className={label}>{t('fields.name')}</span>
                <input
                  maxLength={160}
                  className={input}
                  value={values.name ?? ''}
                  onChange={(event) => set('name', event.target.value)}
                />
              </label>

              <p className="text-xs leading-5 text-content-secondary sm:col-span-2">
                {labels.keyHelp}
              </p>

              <label className="block">
                <span className={label}>{t('fields.rate')}</span>
                <select
                  className={input}
                  value={values.calculation}
                  onChange={(event) => changeCalculation(event.target.value as TaxRateCalculation)}
                >
                  <option value="PERCENTAGE">{t('rateCalculations.PERCENTAGE')}</option>
                  <option value="FIXED_PER_UNIT">{t('rateCalculations.FIXED_PER_UNIT')}</option>
                </select>
              </label>

              <label className="block">
                <span className={label}>{t('fields.rate')}</span>
                <select
                  className={input}
                  value={values.taxableBase}
                  disabled={values.calculation === 'FIXED_PER_UNIT'}
                  onChange={(event) => set('taxableBase', event.target.value as TaxableBaseType)}
                >
                  {(values.calculation === 'PERCENTAGE'
                    ? ['NET_AMOUNT', 'GROSS_AMOUNT']
                    : ['QUANTITY']
                  ).map((base) => (
                    <option key={base} value={base}>
                      {t(`taxableBases.${base}`)}
                    </option>
                  ))}
                </select>
              </label>

              {values.calculation === 'FIXED_PER_UNIT' && (
                <>
                  <label className="block">
                    <span className={label}>{t('rateFields.fixedAmountMinor')}</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      dir="ltr"
                      maxLength={19}
                      required
                      className={input}
                      value={values.fixedAmountMinor ?? ''}
                      onChange={(event) =>
                        set('fixedAmountMinor', normalizeMoneyDigits(event.target.value))
                      }
                    />
                  </label>

                  <label className="block">
                    <span className={label}>{t('rateFields.currencyCode')}</span>
                    <input
                      required
                      maxLength={3}
                      dir="ltr"
                      className={input}
                      value={values.fixedCurrencyCode ?? ''}
                      onChange={(event) =>
                        set('fixedCurrencyCode', event.target.value.toUpperCase())
                      }
                    />
                  </label>

                  <label className="block">
                    <span className={label}>{t('rateFields.quantityScale')}</span>
                    <input
                      type="number"
                      min={0}
                      max={12}
                      step={1}
                      required
                      className={input}
                      value={values.fixedQuantityScale ?? ''}
                      onChange={(event) =>
                        set(
                          'fixedQuantityScale',
                          event.target.value === '' ? null : Number(event.target.value)
                        )
                      }
                    />
                  </label>
                </>
              )}

              <label className="block">
                <span className={label}>{t('rateFields.rounding')}</span>
                <select
                  className={input}
                  value={values.roundingMode}
                  onChange={(event) =>
                    set('roundingMode', event.target.value as TaxRateValues['roundingMode'])
                  }
                >
                  {MONEY_ROUNDING_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {mode}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className={label}>{t('rateFields.minTaxableBase')}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  maxLength={19}
                  className={input}
                  value={values.minimumTaxableBaseMinor ?? ''}
                  onChange={(event) =>
                    set('minimumTaxableBaseMinor', text(normalizeMoneyDigits(event.target.value)))
                  }
                />
              </label>

              <label className="block">
                <span className={label}>{t('rateFields.maxTaxableBase')}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  maxLength={19}
                  className={input}
                  value={values.maximumTaxableBaseMinor ?? ''}
                  onChange={(event) =>
                    set('maximumTaxableBaseMinor', text(normalizeMoneyDigits(event.target.value)))
                  }
                />
              </label>

              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={values.roundPerLine}
                  onChange={(event) => set('roundPerLine', event.target.checked)}
                />
                {t('rateFields.roundPerLine')}
              </label>

              <label className="block">
                <span className={label}>{t('rateFields.sourceReference')}</span>
                <input
                  maxLength={500}
                  className={input}
                  value={values.sourceReference ?? ''}
                  onChange={(event) => set('sourceReference', event.target.value)}
                />
              </label>

              <label className="block">
                <span className={label}>{t('rateFields.sourceDocumentVersion')}</span>
                <input
                  maxLength={160}
                  className={input}
                  value={values.sourceDocumentVersion ?? ''}
                  onChange={(event) => set('sourceDocumentVersion', event.target.value)}
                />
              </label>

              <label className="block sm:col-span-2">
                <span className={label}>{t('fields.description')}</span>
                <textarea
                  rows={3}
                  maxLength={4000}
                  className={`${input} py-2`}
                  value={values.description ?? ''}
                  onChange={(event) => set('description', event.target.value)}
                />
              </label>
            </div>
          </details>

          <p className="text-xs leading-6 text-content-secondary">{labels.draftHelp}</p>
        </fieldset>

        {error && (
          <p role="alert" className="text-sm text-danger">
            {t(error)}
          </p>
        )}

        <div className="flex flex-wrap gap-2 border-t border-line pt-3">
          <button type="submit" disabled={!canSubmit} className={primary}>
            <Save size={16} aria-hidden="true" />
            {saving ? t('actions.saving') : labels.saveDraft}
          </button>

          <button type="button" disabled={saving} onClick={onCancel} className={button}>
            {t('actions.cancel')}
          </button>
        </div>
      </form>
    </dialog>
  )
}

function RatesContent({ identityKey, canManage }: Props): React.JSX.Element {
  const { t } = useTranslation('tax')
  const list = useTaxRates(identityKey)
  const tenantId = identityKey.split(':')[0]

  const [search, setSearch] = useState('')
  const [editor, setEditor] = useState<Editor>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const lock = useRef(false)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(
      () =>
        list.setQuery((old) =>
          old.search === search.trim() ? old : { ...old, page: 1, search: search.trim() }
        ),
      250
    )

    return () => window.clearTimeout(timer)
  }, [search, list.setQuery])

  useEffect(() => {
    if (list.error === 'errors.accessDenied') setEditor(null)
  }, [list.error])

  const blocked =
    busy ||
    editor !== null ||
    list.loading ||
    list.refreshing ||
    Boolean(list.error) ||
    (list.query.search ?? '') !== search.trim()

  function allowed(row: TaxRateDetailRecord): readonly TaxRateStatus[] {
    return nextStatuses(row.status).filter(
      (status) => status !== 'ACTIVE' || row.taxRuleStatus === 'ACTIVE'
    )
  }

  async function changeStatus(row: TaxRateDetailRecord, status: TaxRateStatus): Promise<void> {
    if (
      !canManage ||
      blocked ||
      lock.current ||
      row.tenantId !== tenantId ||
      !allowed(row).includes(status) ||
      !window.confirm(
        `${row.taxRuleName}\n${displayRate(row)}\n${t(`statuses.${status}`)}\n${t('messages.confirmation')}`
      )
    )
      return

    lock.current = true
    setBusy(true)
    setActionError(null)
    setNotice(null)

    try {
      const result = await taxApi.rates.changeStatus({
        rateId: row.id,
        version: row.version,
        status,
        approvalReference: null
      })

      if (
        !isScopedTaxRecord(result, tenantId) ||
        result.id !== row.id ||
        result.version !== row.version + 1 ||
        result.status !== status
      )
        throw new Error('INVALID_TAX_RESPONSE')

      if (mounted.current) {
        setNotice('messages.statusChanged')
        list.refresh()
      }
    } catch (caught: unknown) {
      if (mounted.current) setActionError(taxErrorKey(caught))
    } finally {
      lock.current = false
      if (mounted.current) setBusy(false)
    }
  }

  const pages = Math.max(1, Math.ceil(list.total / list.query.pageSize))

  return (
    <section className="space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Percent size={21} aria-hidden="true" />
          {t('sections.rates')}
        </h2>

        {canManage && (
          <button
            type="button"
            disabled={blocked}
            className={primary}
            onClick={() => {
              setNotice(null)
              setActionError(null)
              setEditor({ kind: 'create' })
            }}
          >
            <Plus size={17} aria-hidden="true" />
            {t('rateFields.newRate')}
          </button>
        )}
      </header>

      <p className="text-xs leading-6 text-content-secondary">
        {t('messages.taxRatesConfigurable')}
      </p>

      {notice && (
        <p role="status" className="text-sm text-success">
          {t(notice)}
        </p>
      )}
      {actionError && (
        <p role="alert" className="text-sm text-danger">
          {t(actionError)}
        </p>
      )}

      <fieldset
        disabled={busy || editor !== null}
        className="flex flex-wrap items-end gap-3 rounded-app-md border border-line bg-surface p-3"
      >
        <label className="min-w-48 flex-1">
          <span className={label}>{t('actions.search')}</span>
          <div className="relative">
            <Search
              size={17}
              aria-hidden="true"
              className="absolute start-3 top-3 text-content-muted"
            />
            <input
              type="search"
              maxLength={120}
              className={`${input} ps-10`}
              value={search}
              placeholder={`${t('fields.taxRule')} / ${t('fields.name')}`}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </label>

        <label className="w-44">
          <span className={label}>{t('fields.status')}</span>
          <select
            className={input}
            value={list.query.status ?? 'ALL'}
            onChange={(event) =>
              list.setQuery((old) => ({
                ...old,
                page: 1,
                status: event.target.value as TaxRateStatus | 'ALL'
              }))
            }
          >
            <option value="ALL">{t('statuses.ALL')}</option>
            {TAX_RATE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(`statuses.${status}`)}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          disabled={list.loading || list.refreshing}
          className={button}
          onClick={list.refresh}
        >
          <RefreshCw
            size={16}
            className={list.refreshing ? 'animate-spin' : ''}
            aria-hidden="true"
          />
          {t('actions.refresh')}
        </button>
      </fieldset>

      <div
        aria-busy={list.loading || list.refreshing}
        className="overflow-hidden rounded-app-lg border border-line bg-surface"
      >
        {list.error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4"
          >
            <p className="text-sm text-danger">{t(list.error)}</p>
            <button
              type="button"
              onClick={list.refresh}
              disabled={list.refreshing}
              className={button}
            >
              {t('actions.retry')}
            </button>
          </div>
        )}

        <div className="mb-pro-table-scroll ">
          <table className="mb-pro-table text-start w-full min-w-[760px]" data-density="compact">
            <thead className="border-b border-line bg-surface-secondary text-xs text-content-secondary">
              <tr>
                {[
                  'fields.taxRule',
                  'fields.rate',
                  'fields.status',
                  'fields.effectiveFrom',
                  'table.actions'
                ].map((key) => (
                  <th key={key} scope="col" className="font-semibold text-xs px-3 py-2 text-start">
                    {t(key)}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-line">
              {list.items.map((row) => (
                <tr key={row.id} className="align-top hover:bg-surface-secondary/40">
                  <td className="min-w-40 px-3 py-2">
                    <p className="font-semibold">{row.taxRuleName}</p>
                    <bdi className="mt-1 block text-xs text-content-secondary">
                      {row.taxRuleCode} · {row.rateKey}
                    </bdi>
                    {row.name && <p className="mt-1 text-xs text-content-secondary">{row.name}</p>}
                  </td>

                  <td className="px-3 py-2">
                    <bdi className="font-semibold tabular-nums">{displayRate(row)}</bdi>
                    {row.calculation === 'FIXED_PER_UNIT' && (
                      <p className="mt-1 text-xs text-content-secondary">
                        {t('rateCalculations.FIXED_PER_UNIT')}
                      </p>
                    )}
                  </td>

                  <td className="px-3 py-2">
                    <span
                      className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${
                        row.status === 'ACTIVE'
                          ? 'bg-emerald-500/10 text-success'
                          : 'bg-surface-secondary text-content-secondary'
                      }`}
                    >
                      {t(`statuses.${row.status}`)}
                    </span>
                  </td>

                  <td className="px-3 py-2 text-xs text-content-secondary">
                    <bdi>{new Date(row.effectiveFrom).toLocaleString()}</bdi>
                    {row.effectiveUntil && (
                      <bdi className="mt-2 block">
                        {new Date(row.effectiveUntil).toLocaleString()}
                      </bdi>
                    )}
                  </td>

                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-2">
                      {canManage && row.status === 'DRAFT' && (
                        <button
                          type="button"
                          disabled={blocked}
                          className={button}
                          onClick={() => {
                            setNotice(null)
                            setActionError(null)
                            setEditor({ kind: 'edit', row })
                          }}
                        >
                          <Pencil size={14} aria-hidden="true" />
                          {t('actions.edit')}
                        </button>
                      )}

                      {canManage &&
                        allowed(row).map((status) => (
                          <button
                            key={status}
                            type="button"
                            disabled={blocked}
                            className={button}
                            onClick={() => void changeStatus(row, status)}
                          >
                            {t(`statuses.${status}`)}
                          </button>
                        ))}
                    </div>

                    {['APPROVED', 'SUSPENDED'].includes(row.status) &&
                      row.taxRuleStatus !== 'ACTIVE' && (
                        <p className="mt-2 max-w-56 text-xs text-content-secondary">
                          {t('messages.activationRequiresRule')}
                        </p>
                      )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {list.loading && (
          <p role="status" className="p-5 text-center text-sm text-content-secondary">
            {t('table.loading')}
          </p>
        )}

        {!list.loading && !list.error && list.items.length === 0 && (
          <p className="p-5 text-center text-sm text-content-secondary">{t('table.empty')}</p>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-3 text-xs text-content-secondary">
          <span>
            {t('table.showing', {
              from: list.total
                ? Math.min(list.total, (list.query.page - 1) * list.query.pageSize + 1)
                : 0,
              to: Math.min(list.total, list.query.page * list.query.pageSize),
              total: list.total
            })}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={blocked || list.query.page <= 1}
              className={button}
              onClick={() => list.setQuery((old) => ({ ...old, page: old.page - 1 }))}
            >
              {t('table.previous')}
            </button>

            <span>{t('table.pageOf', { page: list.query.page, pages })}</span>

            <button
              type="button"
              disabled={blocked || list.query.page >= pages}
              className={button}
              onClick={() => list.setQuery((old) => ({ ...old, page: old.page + 1 }))}
            >
              {t('table.next')}
            </button>
          </div>
        </footer>
      </div>

      {editor && canManage && (
        <RateEditor
          key={editor.kind === 'edit' ? `${editor.row.id}:${editor.row.version}` : 'new'}
          editor={editor}
          identityKey={identityKey}
          onCancel={() => setEditor(null)}
          onSaved={() => {
            setEditor(null)
            setNotice('messages.saved')
            list.refresh()
          }}
        />
      )}
    </section>
  )
}

export default function TaxRateManager(props: Props): React.JSX.Element {
  return <RatesContent key={`${props.identityKey}:${props.canManage}`} {...props} />
}
