// src/renderer/src/features/pricing/components/PriceQuotePreview.tsx
// Live server-calculated subtotal. No client-side price resolution or tax.

import { useEffect, useRef, useState } from 'react'
import { Calculator, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PRICING_METHODS } from '../../../../../shared/contracts/pricing'
import type { PriceQuoteRequest, PriceQuoteResult } from '../../../../../shared/contracts/pricing'
import { pricingErrorKey } from '../hooks/usePricing'
import { scaledToDecimal } from '../hooks/usePriceItems'

export interface PriceQuotePreviewProps {
  readonly identityKey: string
  readonly request: PriceQuoteRequest | null
  readonly canCalculate: boolean
}

const caveats = {
  en: 'This is a price/subtotal preview, not the final invoice total. A listed price may include tax, but tax breakdown, additional tax rules and discounts are not calculated here.',
  fa: 'این پیش‌نمایش قیمت و جمع خط است، نه مبلغ نهایی فاکتور. ممکن است قیمت ثبت‌شده شامل مالیات باشد؛ اما تفکیک مالیات، قوانین اضافی و تخفیف در این مرحله محاسبه نمی‌شوند.',
  ps: 'دا د بیې او فرعي مجموعې مخکتنه ده، نه د فاکتور وروستۍ مجموعه. ثبت شوې بیه ښايي مالیه ولري، خو د مالیې تفصیل، نور قوانین او تخفیفونه دلته نه محاسبه کېږي.'
} as const

export default function PriceQuotePreview({
  identityKey, request, canCalculate
}: PriceQuotePreviewProps): React.JSX.Element {
  const { t, i18n } = useTranslation('pricing')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<PriceQuoteResult | null>(null)
  const [calculated, setCalculated] = useState(false)
  const serial = useRef(0)
  const key = request === null ? '' : JSON.stringify(request)
  const currentKey = useRef(key)
  currentKey.current = `${identityKey}:${key}`
  const warning = i18n.language.startsWith('en') ? caveats.en :
    i18n.language.startsWith('ps') ? caveats.ps : caveats.fa

  useEffect(() => {
    serial.current += 1
    setResult(null)
    setError(null)
    setCalculated(false)
    setLoading(false)
  }, [identityKey, key, canCalculate])

  const calculate = async (): Promise<void> => {
    if (!canCalculate || request === null || loading) return
    const id = ++serial.current
    const capturedKey = currentKey.current
    setLoading(true)
    setError(null)
    setResult(null)
    setCalculated(false)
    try {
      const quote = await window.api.rpc.invoke<PriceQuoteResult | null>(
        PRICING_METHODS.QUOTE_CALCULATE,
        request
      )
      if (id !== serial.current || capturedKey !== currentKey.current) return
      if (quote !== null && (
        quote.productId !== request.productId ||
        quote.currencyCode !== request.currencyCode ||
        quote.quantityScaled !== request.quantityScaled ||
        !/^-?\d+$/.test(quote.subtotalMinor)
      )) throw new Error('INVALID_PRICE_QUOTE_RESPONSE')
      setResult(quote)
      setCalculated(true)
    } catch (cause: unknown) {
      if (id === serial.current && capturedKey === currentKey.current) {
        setError(pricingErrorKey(cause))
      }
    } finally {
      if (id === serial.current && capturedKey === currentKey.current) setLoading(false)
    }
  }

  return (
    <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="flex items-center gap-2 text-base font-bold text-content">
          <Calculator size={19} aria-hidden="true"/>{t('sections.quote')}
        </h2>
        <button type="button" disabled={!canCalculate || request === null || loading}
          onClick={() => void calculate()}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50">
          {loading ? <RefreshCw size={16} className="animate-spin" aria-hidden="true"/> : <Calculator size={16} aria-hidden="true"/>}
          {t('actions.calculate')}
        </button>
      </div>

      {!canCalculate && <p role="alert" className="mt-4 text-sm text-danger">{t('errors.accessDenied')}</p>}
      {canCalculate && request === null && <p className="mt-4 text-sm text-content-secondary">{t('errors.invalidAmount')}</p>}
      {error && <p role="alert" className="mt-4 rounded-lg border border-line p-3 text-sm text-danger">{t(error)}</p>}
      {calculated && result === null && !error && (
        <p role="status" className="mt-4 rounded-xl border border-line bg-surface-secondary p-4 text-sm text-content-secondary">{t('messages.noPrice')}</p>
      )}
      {calculated && result !== null && (
        <div role="status" aria-live="polite" className="mt-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-line bg-surface-secondary p-4">
              <p className="text-xs text-content-secondary">{t('fields.unitPrice')}</p>
              <p dir="ltr" className="mt-2 text-xl font-bold tabular-nums text-content">
                {scaledToDecimal(result.unitPriceScaled, result.unitPriceScale)} {result.currencyCode}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-surface-secondary p-4">
              <p className="text-xs text-content-secondary">{t('fields.subtotal')}</p>
              <p dir="ltr" className="mt-2 text-xl font-bold tabular-nums text-content">
                {scaledToDecimal(result.subtotalMinor, result.currencyMinorUnits)} {result.currencyCode}
              </p>
            </div>
          </div>
          <dl className="grid gap-4 text-xs sm:grid-cols-2">
            <div><dt className="text-content-secondary">{t('fields.priceList')}</dt>
              <dd dir="ltr" className="mt-1 break-all font-mono text-content">{result.priceListId}</dd></div>
            <div><dt className="text-content-secondary">{t('fields.source')}</dt>
              <dd dir="ltr" className="mt-1 break-all font-mono text-content">{result.priceListItemId}</dd></div>
            <div><dt className="text-content-secondary">{t('fields.quantity')}</dt>
              <dd className="mt-1 text-content">{scaledToDecimal(result.quantityScaled, result.quantityScale)}</dd></div>
            <div><dt className="text-content-secondary">{t('fields.taxIncluded')}</dt>
              <dd className="mt-1 text-content">{result.taxIncluded ? '✓' : '—'}</dd></div>
          </dl>
        </div>
      )}
      <p className="mt-4 text-xs leading-6 text-content-secondary">{warning}</p>
    </section>
  )
}
