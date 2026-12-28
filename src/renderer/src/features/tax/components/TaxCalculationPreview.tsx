import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/tax/components/TaxCalculationPreview.tsx
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Calculator, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { PRODUCT_METHODS, isProductId } from '../../../../../shared/contracts/products'

import type { ProductRecord } from '../../../../../shared/contracts/products'

import type { ProductUnitRecord } from '../../../../../shared/contracts/product-details'

import { isCurrencyCode, isMoneyScale } from '../../../../../shared/contracts/money'

import { parseLocalizedMoney, formatExactMoney } from '../../../../../shared/contracts/money-input'

import {
  currencyDisplayName,
  currencyLanguage
} from '../../../../../shared/contracts/currency-reference'

import { findPresetUnit } from '../../../../../shared/contracts/product-presets'

import { isTaxCalculateRequest } from '../../../../../shared/contracts/tax'

import type {
  TaxCalculateRequest,
  TaxCalculateResult,
  TaxMovement
} from '../../../../../shared/contracts/tax'

import { isMatchingTaxPreview } from '../../../../../shared/contracts/tax-preview'

import { isWorkbenchQuantity } from '../../../../../shared/contracts/price-workbench'

import { useSettings } from '../../settings/SettingsProvider'

import { pricingApi } from '../../pricing/hooks/usePricing'

import { readAllPricingReferences, usePricingRead } from '../../pricing/hooks/usePricingRead'

import { taxOperations, taxErrorKey, isScopedTaxRecord } from '../hooks/useTax'

import {
  TaxField,
  TaxText,
  TaxCheck,
  TaxDate,
  TaxReferencePicker,
  taxInput,
  taxButton,
  taxPrimary,
  taxPolicyLabels,
  optionalTaxText
} from './TaxPolicyFields'

export const FILE_PATH =
  'src/renderer/src/features/tax/components/TaxCalculationPreview.tsx' as const

function validUnit(value: unknown, productId: string): value is ProductUnitRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false

  const row = value as Partial<ProductUnitRecord>

  return (
    isProductId(row.id) &&
    row.productId === productId &&
    isProductId(row.unitId) &&
    typeof row.unitOwnerKey === 'string' &&
    typeof row.unitName === 'string' &&
    typeof row.status === 'string' &&
    typeof row.isBaseUnit === 'boolean' &&
    (row.productVariantId === null || isProductId(row.productVariantId)) &&
    typeof row.isSalesUnit === 'boolean' &&
    typeof row.isPurchaseUnit === 'boolean' &&
    typeof row.allowFractionalQuantity === 'boolean' &&
    isMoneyScale(row.quantityScale)
  )
}

interface PreviewState {
  readonly key: string
  readonly result: TaxCalculateResult | null
  readonly error: string | null
}

function CalculatorContent({ identityKey }: { identityKey: string }): React.JSX.Element {
  const { t, i18n } = useTranslation('tax')

  const language = currencyLanguage(i18n.language)
  const common = taxPolicyLabels(i18n.language)

  const labels = {
    fa: {
      general: 'قوانین عمومی کسب‌وکار',
      total: 'مبلغ کل جنس (نه قیمت یک واحد)',
      quantity: 'مقدار',
      unit: 'واحد اصلی جنس',
      currency: 'ارز',
      missingUnit: 'واحد اصلی معتبر برای این معامله وجود ندارد.',
      invalidQuantity: 'مقدار با واحد و محدودیت‌های جنس سازگار نیست.',
      settings: 'تنظیمات معتبر ارز در دسترس نیست.',
      current: 'زمان فعلی، اگر تاریخ خالی باشد',
      historical: 'تاریخ گذشته براساس رکوردهای فعلی محاسبه می‌شود، نه اسناد تاریخی.',
      noRule: 'نبود قانون فعال به معنی معافیت مالیاتی نیست.',
      before: 'پیش از معافیت',
      after: 'مالیات اعمال‌شده',
      relief: 'معافیت'
    },

    ps: {
      general: 'د سوداګرۍ عمومي قوانین',
      total: 'د جنس ټول مبلغ (د یوه واحد بیه نه ده)',
      quantity: 'مقدار',
      unit: 'د جنس اصلي واحد',
      currency: 'اسعار',
      missingUnit: 'د دې معاملې لپاره معتبر اصلي واحد نشته.',
      invalidQuantity: 'مقدار د جنس له واحد او حدودو سره برابر نه دی.',
      settings: 'د اسعارو معتبر تنظیمات نشته.',
      current: 'که نېټه تشه وي، اوسنی وخت',
      historical: 'تېره نېټه د اوسنیو ریکارډونو پر بنسټ محاسبه کېږي، نه تاریخي اسناد.',
      noRule: 'د فعال قانون نشتوالی د مالیې معافیت نه دی.',
      before: 'له معافیت مخکې',
      after: 'پلي شوې مالیه',
      relief: 'معافیت'
    },

    en: {
      general: 'Tenant-wide rules',
      total: 'Total product amount (not unit price)',
      quantity: 'Quantity',
      unit: 'Product base unit',
      currency: 'Currency',
      missingUnit: 'No valid base unit is available for this transaction.',
      invalidQuantity: 'Quantity does not match the product unit or limits.',
      settings: 'Valid currency settings are unavailable.',
      current: 'Current time when date is blank',
      historical: 'Past dates use current records, not historical documents.',
      noRule: 'No active rule does not establish tax exemption.',
      before: 'Before exemption',
      after: 'Applied tax',
      relief: 'Exemption'
    }
  }[language]

  const settings = useSettings()

  const [tenantId, userId] = identityKey.split(':')

  const snapshot =
    settings.snapshot?.tenant.id === tenantId && settings.snapshot.userId === userId
      ? settings.snapshot
      : null

  const [entitySelection, setEntitySelection] = useState<string | null | undefined>(undefined)

  const [currencySelection, setCurrencySelection] = useState<string | null>(null)

  const [productId, setProductId] = useState<string | null>(null)

  const [partyId, setPartyId] = useState<string | null>(null)

  const [amount, setAmount] = useState('')
  const [quantity, setQuantity] = useState('1')

  const [transactionType, setTransactionType] = useState<'SALE' | 'PURCHASE'>('SALE')

  const [movement, setMovement] = useState<TaxMovement>('DOMESTIC')

  const [country, setCountry] = useState('AF')
  const [region, setRegion] = useState('')
  const [city, setCity] = useState('')
  const [jurisdiction, setJurisdiction] = useState('')

  const [included, setIncluded] = useState(false)

  const [at, setAt] = useState<string | null>(null)

  const [initialTime] = useState(() => new Date().toISOString())

  const [busy, setBusy] = useState(false)

  const [preview, setPreview] = useState<PreviewState | null>(null)

  const lock = useRef(false)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true

    return () => {
      mounted.current = false
    }
  }, [])

  const entity =
    entitySelection === undefined ? (snapshot?.legalEntity?.id ?? null) : entitySelection

  const entityValid = entity === null || snapshot?.legalEntity?.id === entity

  const currencies = Array.from(
    new Set((snapshot?.activeCurrencies ?? []).filter(isCurrencyCode))
  ).sort()

  const configured =
    entity === null
      ? snapshot?.configuration.defaultCurrencyCode
      : snapshot?.legalEntityConfiguration?.defaultCurrencyCode

  const currencyCode =
    currencySelection && currencies.includes(currencySelection)
      ? currencySelection
      : configured && currencies.includes(configured)
        ? configured
        : currencies.length === 1
          ? currencies[0]
          : ''

  const currency = usePricingRead(
    currencyCode ? JSON.stringify([identityKey, currencyCode, entity]) : null,

    async () => {
      const row = await pricingApi.currencies.get({
        currencyCode
      })

      if (!row || row.status !== 'ACTIVE') {
        throw new Error('INVALID_REQUEST')
      }

      return row
    }
  )

  const details = usePricingRead(
    productId ? JSON.stringify([identityKey, productId]) : null,

    async (current) => {
      if (!productId) {
        throw new Error('INVALID_REQUEST')
      }

      const product = await window.api.rpc.invoke<ProductRecord | null>(PRODUCT_METHODS.GET, {
        productId
      })

      if (
        !product ||
        !isScopedTaxRecord(product, tenantId) ||
        product.id !== productId ||
        product.status !== 'ACTIVE'
      ) {
        throw new Error('INVALID_TAX_RESPONSE')
      }

      const units = await readAllPricingReferences(
        PRODUCT_METHODS.UNITS_LIST,
        productId,

        (row): row is ProductUnitRecord => validUnit(row, productId),

        current
      )

      return {
        product,
        units
      }
    }
  )

  const product = details.value?.product ?? null
  const purchase = transactionType === 'PURCHASE'
  const base = product?.baseUnit

  const applicable = (details.value?.units ?? []).filter(
    (row) =>
      row.status === 'ACTIVE' &&
      row.isBaseUnit &&
      row.productVariantId === null &&
      row.unitId === product?.baseUnitId &&
      row.unitId === base?.id &&
      row.unitOwnerKey === base?.ownerKey &&
      (purchase ? row.isPurchaseUnit : row.isSalesUnit)
  )

  const unit = applicable.length === 1 ? applicable[0] : null

  const amountMinor = currency.value ? parseLocalizedMoney(amount, currency.value.minorUnits) : null

  const quantityScaled = unit ? parseLocalizedMoney(quantity, unit.quantityScale) : null

  const quantityValid =
    unit !== null &&
    quantityScaled !== null &&
    isWorkbenchQuantity(quantityScaled, unit, purchase) &&
    ((product?.allowFractionalQuantity && base?.allowsFractionalQuantity) ||
      BigInt(quantityScaled) % 10n ** BigInt(unit.quantityScale) === 0n)

  const eligible = product !== null && (purchase ? product.isPurchasable : product.isSellable)

  let request: TaxCalculateRequest | null = null

  if (
    product &&
    eligible &&
    unit &&
    quantityValid &&
    quantityScaled !== null &&
    amountMinor !== null &&
    currency.value &&
    entityValid &&
    snapshot &&
    !details.loading &&
    !details.refreshing &&
    !details.error &&
    !currency.loading &&
    !currency.refreshing &&
    !currency.error
  ) {
    const candidate: TaxCalculateRequest = {
      productId: product.id,
      partyId,
      legalEntityId: entity,
      currencyCode,
      amountMinor,
      quantityScaled,
      quantityScale: unit.quantityScale,
      at: at ?? initialTime,
      transactionType,
      movement,
      countryCode: country.trim().toUpperCase(),
      regionCode: optionalTaxText(region),
      cityCode: optionalTaxText(city),
      jurisdictionCode: optionalTaxText(jurisdiction),
      priceTaxIncluded: included
    }

    if (isTaxCalculateRequest(candidate)) {
      request = candidate
    }
  }

  const key = JSON.stringify([
    identityKey,
    request,
    product?.version,
    unit?.version,
    currency.value?.version,
    at
  ])

  const currentKey = useRef(key)
  currentKey.current = key

  useEffect(() => {
    setPreview((old) => (old?.key === key ? old : null))
  }, [key])

  const visible = preview?.key === key ? preview : null

  const result = visible?.result ?? null

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (!request || !currency.value || lock.current) return

    const actual: TaxCalculateRequest = {
      ...request,
      at: at ?? new Date().toISOString()
    }

    const scale = currency.value.minorUnits

    lock.current = true
    setBusy(true)
    setPreview(null)

    try {
      const response = await taxOperations.calculate(actual)

      if (!isMatchingTaxPreview(response, actual, scale)) {
        throw new Error('INVALID_TAX_RESPONSE')
      }

      if (mounted.current && currentKey.current === key) {
        setPreview({
          key,
          result: response,
          error: null
        })
      }
    } catch (error: unknown) {
      if (mounted.current && currentKey.current === key) {
        setPreview({
          key,
          result: null,
          error: taxErrorKey(error)
        })
      }
    } finally {
      lock.current = false

      if (mounted.current) {
        setBusy(false)
      }
    }
  }

  function money(value: string, row: TaxCalculateResult): string {
    const formatted = formatDisplayScaled(value, row.currencyMinorUnits, row.currencyMinorUnits)

    return `${formatted} ${row.currencyCode}`
  }

  const unitName =
    unit && base ? (findPresetUnit(base.code)?.names[language] ?? unit.unitName) : '—'

  const readError = details.error ?? currency.error

  return (
    <section className="space-y-3">
      <header className="flex items-start gap-3">
        <Calculator size={24} aria-hidden="true" />

        <div>
          <h2 className="text-xl font-semibold">{t('sections.calculator')}</h2>

          <p className="mt-1 text-xs leading-6 text-content-secondary">{t('h.previewOnly')}</p>
        </div>
      </header>

      <form
        onSubmit={(event) => void submit(event)}
        className="mb-panel mb-pro-surface space-y-2.5 rounded-app-lg border border-line bg-surface p-4"
      >
        <fieldset disabled={busy} className="space-y-3">
          <TaxReferencePicker
            identityKey={identityKey}
            kind="product"
            name={common.product}
            required
            value={productId}
            selectedName={product?.name}
            onChange={(row) => {
              setProductId(row?.id ?? null)
              setQuantity('1')
              setPreview(null)
            }}
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <TaxField name={common.company}>
              <select
                className={taxInput}
                value={entity ?? ''}
                onChange={(event) => {
                  setEntitySelection(event.target.value || null)

                  setCurrencySelection(null)
                }}
              >
                <option value="">{labels.general}</option>

                {snapshot?.legalEntity && (
                  <option value={snapshot.legalEntity.id}>{snapshot.legalEntity.name}</option>
                )}
              </select>
            </TaxField>

            <TaxField name={t('fields.transactionType')}>
              <select
                className={taxInput}
                value={transactionType}
                onChange={(event) => {
                  setTransactionType(event.target.value === 'PURCHASE' ? 'PURCHASE' : 'SALE')

                  setQuantity('1')
                }}
              >
                <option value="SALE">{t('transactionTypes.SALE')}</option>

                <option value="PURCHASE">{t('transactionTypes.PURCHASE')}</option>
              </select>
            </TaxField>

            <TaxField name={labels.currency}>
              <select
                className={taxInput}
                value={currencyCode}
                onChange={(event) => setCurrencySelection(event.target.value || null)}
              >
                <option value="">—</option>

                {currencies.map((code) => (
                  <option key={code} value={code}>
                    {code}
                    {currency.value?.code === code
                      ? ` · ${currencyDisplayName(currency.value, language)}`
                      : ''}
                  </option>
                ))}
              </select>
            </TaxField>

            <TaxField name={labels.unit}>
              <input className={`${taxInput} bg-surface-secondary`} readOnly value={unitName} />
            </TaxField>

            <TaxField name={`${labels.total} *`}>
              <input
                type="text"
                dir="ltr"
                inputMode="decimal"
                maxLength={48}
                required
                className={taxInput}
                placeholder="0.00"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            </TaxField>

            <TaxField name={`${labels.quantity} *`}>
              <input
                type="text"
                dir="ltr"
                inputMode="decimal"
                maxLength={48}
                required
                className={taxInput}
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
              />
            </TaxField>
          </div>

          {!snapshot && (
            <div className="flex items-center gap-3 text-xs text-content-secondary">
              {labels.settings}

              <button
                type="button"
                disabled={settings.state === 'loading'}
                className={taxButton}
                onClick={() => void settings.reload()}
              >
                {t('actions.retry')}
              </button>
            </div>
          )}

          {(details.loading || currency.loading) && (
            <p role="status" className="text-xs text-content-secondary">
              {t('table.loading')}
            </p>
          )}

          {readError && (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-danger">
              {t(readError, {
                defaultValue: t('errors.unknown')
              })}

              <button
                type="button"
                className={taxButton}
                onClick={() => {
                  details.refresh()
                  currency.refresh()
                }}
              >
                {t('actions.retry')}
              </button>
            </div>
          )}

          {product && !details.loading && (!unit || !eligible) && (
            <p className="text-xs text-danger">{labels.missingUnit}</p>
          )}

          {unit && !quantityValid && (
            <p className="text-xs text-danger">{labels.invalidQuantity}</p>
          )}

          {amount.trim() !== '' && currency.value && amountMinor === null && (
            <p className="text-xs text-danger">{t('errors.invalidPayload')}</p>
          )}

          <TaxCheck name={t('h.priceTaxIncluded')} value={included} onChange={setIncluded} />

          <TaxReferencePicker
            identityKey={identityKey}
            kind="party"
            name={`${common.party} (${common.optional})`}
            value={partyId}
            onChange={(row) => setPartyId(row?.id ?? null)}
          />

          <details className="rounded-app-md border border-line p-3">
            <summary className="cursor-pointer text-sm font-medium">{t('h.advanced')}</summary>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <TaxText
                name={t('fields.countryCode')}
                value={country}
                maxLength={2}
                required
                onChange={(value) => setCountry(value.toUpperCase())}
              />

              <TaxField name={t('h.movement')}>
                <select
                  className={taxInput}
                  value={movement}
                  onChange={(event) => {
                    const value = event.target.value

                    if (value === 'DOMESTIC' || value === 'IMPORT' || value === 'EXPORT') {
                      setMovement(value)
                    }
                  }}
                >
                  <option value="DOMESTIC">{t('h.DOMESTIC')}</option>

                  <option value="IMPORT">{t('h.IMPORT')}</option>

                  <option value="EXPORT">{t('h.EXPORT')}</option>
                </select>
              </TaxField>

              <TaxDate
                name={`${t('fields.effectiveFrom')} — ${labels.current}`}
                value={at}
                onChange={setAt}
              />

              <TaxText
                name={t('fields.regionCode')}
                value={region}
                maxLength={40}
                onChange={setRegion}
              />

              <TaxText name={t('h.cityCode')} value={city} maxLength={40} onChange={setCity} />

              <TaxText
                name={t('fields.jurisdictionCode')}
                value={jurisdiction}
                maxLength={40}
                onChange={setJurisdiction}
              />
            </div>

            {at && <p className="mt-3 text-xs text-content-secondary">{labels.historical}</p>}
          </details>
        </fieldset>

        {visible?.error && (
          <p role="alert" className="text-sm text-danger">
            {t(visible.error, {
              defaultValue: t('errors.unknown')
            })}
            {' — '}
            {t('h.unsupportedHint')}
          </p>
        )}

        <button type="submit" disabled={busy || request === null} className={taxPrimary}>
          {busy ? (
            <RefreshCw size={16} className="animate-spin" aria-hidden="true" />
          ) : (
            <Calculator size={16} aria-hidden="true" />
          )}

          {t(busy ? 'actions.saving' : 'actions.calculate')}
        </button>
      </form>

      {result && (
        <div role="status" className="space-y-3 rounded-app-lg border border-line bg-surface p-4">
          {result.status === 'NO_APPLICABLE_RULE' ? (
            <>
              <h3 className="font-semibold">{t('h.noApplicableRules')}</h3>

              <p className="text-sm text-content-secondary">{labels.noRule}</p>

              <p className="font-semibold">
                <bdi>{money(result.inputAmountMinor, result)}</bdi>
              </p>
            </>
          ) : (
            <>
              <h3 className="font-semibold">{t('h.previewResult')}</h3>

              <div className="grid grid-cols-2 gap-2 lg:grid-cols-3 xl:grid-cols-5">
                {(
                  [
                    ['h.inputAmount', result.inputAmountMinor],
                    ['fields.netAmount', result.netAmountMinor],
                    ['fields.taxAmount', result.totalTaxMinor],
                    ['h.withholding', result.totalWithholdingMinor],
                    ['h.payableAmount', result.payableAmountMinor]
                  ] as const
                ).map(([label, value]) => (
                  <div key={label} className="min-w-0 rounded-app-md border border-line p-2">
                    <p className="text-xs text-content-secondary">{t(label)}</p>

                    <bdi className="mt-1 block text-sm font-semibold mb-pro-number">
                      {money(value, result)}
                    </bdi>
                  </div>
                ))}
              </div>

              <div className="mb-pro-table-scroll ">
                <table className="mb-pro-table text-start w-full min-w-[700px]" data-density="compact">
                  <thead className="text-content-secondary border-b border-line bg-surface-secondary">
                    <tr>
                      {[
                        t('fields.taxRule'),
                        t('fields.treatment'),
                        labels.before,
                        labels.relief,
                        labels.after
                      ].map((text, i) => (
                        <th key={i} scope="col" data-align={i>=2?'end':undefined} className="font-semibold px-3 py-2 text-start text-xs">
                          {text}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-line">
                    {result.lines.map((line) => (
                      <tr key={`${line.taxRuleId}:${line.rateKey ?? ''}`}>
                        <td className="px-3 py-2">
                          <bdi>{line.taxRuleCode}</bdi>

                          <p className="text-xs text-content-secondary">
                            {line.rateKey ?? '—'}
                            {' · '}
                            {t(`mechanisms.${line.mechanism}`, {
                              defaultValue: line.mechanism
                            })}
                          </p>
                        </td>

                        <td className="px-3 py-2">
                          {t(`treatments.${line.treatment}`, {
                            defaultValue: line.treatment
                          })}
                        </td>

                        <td className="mb-pro-number px-3 py-2" data-numeric="true">
                          <bdi>{money(line.taxBeforeExemptionMinor, result)}</bdi>
                        </td>

                        <td className="px-3 py-2">
                          <bdi>
                            {line.exemptionId
                              ? `${formatExactMoney(String(line.exemptPercentageBasisPoints), 2)}%`
                              : '—'}
                          </bdi>
                        </td>

                        <td className="mb-pro-number px-3 py-2 font-semibold" data-numeric="true">
                          <bdi>{money(line.taxMinor, result)}</bdi>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <p className="text-xs leading-6 text-content-secondary">{t('h.previewOnly')}</p>
        </div>
      )}
    </section>
  )
}

export default function TaxCalculationPreview(props: { identityKey: string }): React.JSX.Element {
  return <CalculatorContent key={props.identityKey} {...props} />
}
