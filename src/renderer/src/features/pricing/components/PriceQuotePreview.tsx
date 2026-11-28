// src/renderer/src/features/pricing/components/PriceQuotePreview.tsx

import { useEffect, useRef, useState } from 'react'
import { Calculator, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { PRICING_METHODS } from '../../../../../shared/contracts/pricing'

import type {
  PriceQuoteRequest,
  PriceQuoteResult,
  PriceListRecord
} from '../../../../../shared/contracts/pricing'

import { isMatchingPriceQuote } from '../../../../../shared/contracts/price-workbench'

import { priceListErrorKey } from '../hooks/usePriceLists'
import { scaledToDecimal } from '../hooks/usePriceItems'

export interface PriceQuotePreviewProps {
  readonly identityKey: string
  readonly request: PriceQuoteRequest | null
  readonly canCalculate: boolean
  readonly priceLists?: readonly PriceListRecord[]
  readonly live?: boolean
  readonly revision?: number
}

interface QuoteState {
  readonly key: string
  readonly result: PriceQuoteResult | null
  readonly calculated: boolean
  readonly pending: boolean
  readonly error: string | null
}

export default function PriceQuotePreview({
  identityKey,
  request,
  canCalculate,
  priceLists = [],
  live = false,
  revision = 0
}: PriceQuotePreviewProps): React.JSX.Element {
  const { t, i18n } = useTranslation('pricing')

  const [state, setState] = useState<QuoteState | null>(null)

  const serial = useRef(0)
  const lock = useRef<string | null>(null)
  const mounted = useRef(false)

  const key = JSON.stringify([identityKey, request, canCalculate, live, revision])

  const currentKey = useRef(key)
  currentKey.current = key

  useEffect(() => {
    mounted.current = true

    return () => {
      mounted.current = false
      serial.current += 1
      lock.current = null
    }
  }, [])

  const current = canCalculate && state?.key === key ? state : null

  const language = i18n.language.startsWith('en')
    ? 'en'
    : i18n.language.startsWith('ps')
      ? 'ps'
      : 'fa'

  const labels = {
    fa: {
      complete: 'ابتدا جنس، واحد، ارز و مقدار معتبر را تعیین کنید.',
      automatic: 'لیست انتخاب‌شده توسط سیستم',
      warning:
        'این مبلغ پیش‌نمایش قیمت است، نه مجموع نهایی فاکتور. مالیات اضافی، تخفیف و هزینه‌های دیگر در آن محاسبه نمی‌شوند.',
      historical:
        'پیش‌نمایش تاریخ گذشته براساس رکوردهای فعلی است و بازسازی قطعی فاکتور تاریخی محسوب نمی‌شود.',
      included: 'قیمت ثبت‌شده شامل مالیات است.'
    },
    ps: {
      complete: 'لومړی جنس، واحد، اسعار او معتبر مقدار وټاکئ.',
      automatic: 'د سیسټم له خوا ټاکل شوی لېست',
      warning:
        'دا د بیې مخکتنه ده، نه د وروستي فاکتور مجموعه. اضافي مالیه، تخفیف او نور لګښتونه نه محاسبه کېږي.',
      historical: 'د تېرې نېټې مخکتنه پر اوسنیو ریکارډونو ولاړه ده، نه د پخواني فاکتور بیا جوړول.',
      included: 'مالیه په ثبت شوې بیه کې شامله ده.'
    },
    en: {
      complete: 'Select a product, valid unit, currency and quantity first.',
      automatic: 'List selected by the server',
      warning:
        'This is a price preview, not a final invoice total. Additional tax, discounts and other charges are not calculated here.',
      historical:
        'Past-date previews use current records and do not reconstruct historical invoices.',
      included: 'The stored price includes tax.'
    }
  }[language]

  async function calculate(): Promise<void> {
    if (!request || !canCalculate || lock.current === key) {
      return
    }

    const actualRequest: PriceQuoteRequest = live
      ? { ...request, at: new Date().toISOString() }
      : request

    const id = ++serial.current
    lock.current = key

    const active = (): boolean =>
      mounted.current && serial.current === id && currentKey.current === key

    setState((previous) => ({
      key,
      result: previous?.key === key ? previous.result : null,
      calculated: previous?.key === key && previous.calculated,
      pending: true,
      error: null
    }))

    try {
      const quote = await window.api.rpc.invoke<unknown>(
        PRICING_METHODS.QUOTE_CALCULATE,
        actualRequest
      )

      if (!active()) return

      if (quote !== null && !isMatchingPriceQuote(quote, actualRequest)) {
        throw new Error('INVALID_REQUEST')
      }

      setState({
        key,
        result: quote,
        calculated: true,
        pending: false,
        error: null
      })
    } catch (caught: unknown) {
      if (!active()) return

      setState({
        key,
        result: null,
        calculated: false,
        pending: false,
        error: priceListErrorKey(caught)
      })
    } finally {
      if (serial.current === id) {
        lock.current = null
      }
    }
  }

  const quote = current?.result ?? null

  const list = quote ? priceLists.find((row) => row.id === quote.priceListId) : null

  return (
    <section
      aria-busy={current?.pending === true}
      className="space-y-4 rounded-2xl border border-line bg-surface p-4 sm:p-5"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-semibold text-content">
          <Calculator size={20} aria-hidden="true" />
          {t('sections.quote')}
        </h2>

        <button
          type="button"
          disabled={!request || !canCalculate || current?.pending}
          onClick={() => void calculate()}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40"
        >
          {current?.pending ? (
            <RefreshCw size={16} className="animate-spin" aria-hidden="true" />
          ) : (
            <Calculator size={16} aria-hidden="true" />
          )}

          {t('actions.calculate')}
        </button>
      </header>

      {!canCalculate ? (
        <p className="text-sm text-danger">{t('errors.accessDenied')}</p>
      ) : !request ? (
        <p className="text-sm text-content-secondary">{labels.complete}</p>
      ) : null}

      {current?.error && (
        <p role="alert" className="text-sm text-danger">
          {t(current.error)}
        </p>
      )}

      {current?.calculated && quote === null && (
        <p
          role="status"
          className="rounded-xl border border-line bg-surface-secondary p-4 text-sm text-content-secondary"
        >
          {t('messages.noPrice')}
        </p>
      )}

      {quote && (
        <div aria-live="polite" className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-line p-4">
              <p className="text-xs text-content-secondary">{t('fields.unitPrice')}</p>

              <bdi className="mt-2 block text-xl font-bold tabular-nums text-content">
                {scaledToDecimal(quote.unitPriceScaled, quote.unitPriceScale)} {quote.currencyCode}
              </bdi>
            </div>

            <div className="rounded-xl border border-line bg-surface-secondary p-4">
              <p className="text-xs text-content-secondary">{t('fields.subtotal')}</p>

              <bdi className="mt-2 block text-2xl font-bold tabular-nums text-content">
                {scaledToDecimal(quote.subtotalMinor, quote.currencyMinorUnits)}{' '}
                {quote.currencyCode}
              </bdi>
            </div>
          </div>

          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-content-secondary">{t('fields.priceList')}</dt>

              <dd className="mt-1 font-medium text-content">{list?.name ?? labels.automatic}</dd>
            </div>

            <div>
              <dt className="text-xs text-content-secondary">{t('fields.quantity')}</dt>

              <dd className="mt-1 text-content">
                <bdi>{scaledToDecimal(quote.quantityScaled, quote.quantityScale)}</bdi>
              </dd>
            </div>
          </dl>

          {quote.taxIncluded && <p className="text-xs text-content-secondary">{labels.included}</p>}
        </div>
      )}

      <p className="border-t border-line pt-3 text-xs leading-6 text-content-secondary">
        {labels.warning}
        {!live && <> {labels.historical}</>}
      </p>
    </section>
  )
}
