import { formatDocumentMoney } from '../../../lib/number-format'
import { UiTable, UiTableHead, UiTh, UiTd, UiCellText } from '../../../components/ui/UiTable'
// src/renderer/src/features/purchase-returns/components/PurchaseReturnReadinessPanel.tsx
import { useCallback, useEffect, useRef, useState } from 'react'
import { ClipboardCheck, Wallet, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PurchaseReturnRecord } from '../../../../../shared/contracts/purchase-returns'
import { isPurchaseReturnLineReadinessRequest } from '../../../../../shared/contracts/purchase-return-line-readiness'
import type { PurchaseReturnLineReadinessResult } from '../../../../../shared/contracts/purchase-return-line-readiness'
import { isPostPurchaseReturnCreditRequest, isPurchaseReturnCreditReadinessRequest } from '../../../../../shared/contracts/purchase-return-credit-readiness'
import type { PurchaseReturnCreditReadinessResult } from '../../../../../shared/contracts/purchase-return-credit-readiness'
import { isInventoryInteger, isPurchaseNonnegativeInt64 } from '../../../../../shared/contracts/purchasing-validation'
import { usePurchasingInvalidation } from '../../purchasing/hooks/usePurchasingResources'
import { purchaseReturnApi, purchaseReturnErrorKey, purchaseReturnUiButton, purchaseReturnUiCard } from '../hooks/usePurchaseReturnResources'
import type { PurchaseReturnScope } from '../hooks/usePurchaseReturnResources'
import PurchaseReturnWorkflowFeedback from './PurchaseReturnWorkflowFeedback'

export interface PurchaseReturnReadinessPanelProps {
  readonly identityKey: string
  readonly scope: PurchaseReturnScope
  readonly record: PurchaseReturnRecord
  readonly canCheckStock: boolean
  readonly canCheckCredit: boolean
  readonly onUpdated?: () => void
  readonly onBusyChange?: (busy: boolean) => void
}

const blockers = new Set([
  'RETURN_NOT_POSTED', 'SOURCE_INVOICE_NOT_POSTED', 'RETURN_STOCK_LEDGER_MISMATCH',
  'PAYABLE_ACCOUNT_UNAVAILABLE', 'SOURCE_INVOICE_JOURNAL_UNVERIFIED', 'ACCOUNTING_MODULE_PENDING',
  'RETURN_EVIDENCE_INVALID', 'ACCOUNTING_NOT_READY', 'ACCESS_DENIED', 'EXISTING_CREDIT_INVALID'
])

function matchingStock(result: PurchaseReturnLineReadinessResult, record: PurchaseReturnRecord): boolean {
  if (!result || result.returnId !== record.id || result.version !== record.version ||
    result.status !== record.status || result.sourceVerified !== true || typeof result.stockReady !== 'boolean' ||
    !Array.isArray(result.items) || result.items.length !== record.lines.length || result.items.length > 100 ||
    new Set(result.items.map(item => item?.lineKey)).size !== result.items.length) return false
  const lines = new Map(record.lines.map(line => [line.lineKey, line.originalPurchaseInvoiceLineId]))
  return result.items.every(item => !!item && lines.get(item.lineKey) === item.sourceLineId &&
    item.sourceValid === true && typeof item.stockReady === 'boolean' &&
    ['READY', 'INSUFFICIENT_AVAILABLE', 'INVALID_PROJECTION'].includes(item.stockIssueCode) &&
    item.stockReady === (item.stockIssueCode === 'READY')) &&
    result.stockReady === result.items.every(item => item.stockReady)
}

function matchingCredit(result: PurchaseReturnCreditReadinessResult, record: PurchaseReturnRecord): boolean {
  if (!result || result.returnId !== record.id || result.version !== record.version ||
    result.status !== record.status || result.originalPurchaseInvoiceId !== record.originalPurchaseInvoiceId ||
    ![result.sourceInvoicePosted, result.stockPostingVerified, result.financialPostingEnabled, result.creditApplied].every(value => typeof value === 'boolean') ||
    !Array.isArray(result.currencies) || result.currencies.length !== record.currencyTotals.length || result.currencies.length > 2 ||
    new Set(result.currencies.map(item => item?.currencyCode)).size !== result.currencies.length ||
    !Array.isArray(result.blockers) || result.blockers.length > blockers.size ||
    new Set(result.blockers).size !== result.blockers.length || !result.blockers.every(value => blockers.has(value)) ||
    (result.minorUnits !== undefined && !isInventoryInteger(result.minorUnits, 0, 6)) ||
    (result.fingerprint !== undefined && !/^[a-f0-9]{64}$/.test(result.fingerprint)) ||
    (result.journalCode !== undefined && (typeof result.journalCode !== 'string' || !result.journalCode.trim() || result.journalCode.length > 64))) return false
  const totals = new Map(record.currencyTotals.map(total => [total.currencyCode, total.totalMinor]))
  if (!result.currencies.every(item => !!item && isPurchaseNonnegativeInt64(item.returnTotalMinor) &&
    totals.get(item.currencyCode) === item.returnTotalMinor && typeof item.supplierPayableAccountReady === 'boolean' &&
    typeof item.sourceInvoiceJournalVerified === 'boolean')) return false
  if (result.financialPostingEnabled || result.creditApplied) {
    if (record.status !== 'POSTED' || !result.sourceInvoicePosted || !result.stockPostingVerified ||
      result.blockers.length || !result.currencies.every(item => item.supplierPayableAccountReady && item.sourceInvoiceJournalVerified)) return false
  }
  return result.creditApplied
    ? !result.financialPostingEnabled && !!result.journalCode
    : !result.journalCode && (!result.financialPostingEnabled || (!!result.fingerprint && isInventoryInteger(result.minorUnits, 0, 6)))
}

function Content({ scope, record, canCheckStock, canCheckCredit, onUpdated, onBusyChange }: PurchaseReturnReadinessPanelProps) {
  const { t,i18n } = useTranslation('purchaseReturns')
  const minorLabel=i18n.language.startsWith('en')?'minor units':i18n.language.startsWith('ps')?'فرعي واحدونه':'واحد فرعی ارز'
  const [stock, setStock] = useState<PurchaseReturnLineReadinessResult | null>(null)
  const [credit, setCredit] = useState<PurchaseReturnCreditReadinessResult | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [activity, setActivity] = useState<'stock' | 'credit' | 'post' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [stale, setStale] = useState(false)
  const mounted = useRef(true)
  const generation = useRef(0)
  const busy = useRef<'stock' | 'credit' | 'post' | null>(null)
  const lockRef = useRef(onBusyChange)
  lockRef.current = onBusyChange
  const sameScope = record.legalEntityId === scope.legalEntityId && record.branchId === scope.branchId
  const checkStock = sameScope && canCheckStock && !['POSTED', 'CANCELLED', 'VOIDED'].includes(record.status)
  const checkCredit = sameScope && canCheckCredit
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      generation.current++
      if (busy.current === 'post') lockRef.current?.(false)
    }
  }, [])
  const invalidate = useCallback(() => {
    generation.current++
    setStock(null)
    setCredit(null)
    setConfirmed(false)
    setError(null)
    setStale(true)
  }, [])
  usePurchasingInvalidation(checkStock || checkCredit, invalidate)

  async function check(kind: 'stock' | 'credit'): Promise<void> {
    if (busy.current || (kind === 'stock' ? !checkStock : !checkCredit)) return
    const request = { ...scope, returnId: record.id }
    if (!isPurchaseReturnLineReadinessRequest(request) || !isPurchaseReturnCreditReadinessRequest(request)) return
    const epoch = generation.current
    busy.current = kind
    setActivity(kind)
    setError(null)
    setConfirmed(false)
    setStale(false)
    if (kind === 'stock') setStock(null)
    else setCredit(null)
    try {
      if (kind === 'stock') {
        const result = await purchaseReturnApi.lineReadiness(request)
        if (!mounted.current || epoch !== generation.current) return
        if (!matchingStock(result, record)) throw new Error('INVALID_RESPONSE')
        setStock(result)
      } else {
        const result = await purchaseReturnApi.creditReadiness(request)
        if (!mounted.current || epoch !== generation.current) return
        if (!matchingCredit(result, record)) throw new Error('INVALID_RESPONSE')
        setCredit(result)
      }
    } catch (failure: unknown) {
      if (mounted.current && epoch === generation.current) setError(purchaseReturnErrorKey(failure))
    } finally {
      busy.current = null
      if (mounted.current) setActivity(null)
    }
  }

  async function postCredit(): Promise<void> {
    if (busy.current || !checkCredit || record.status !== 'POSTED' || !confirmed ||
      !credit?.financialPostingEnabled || credit.creditApplied || !credit.fingerprint || !matchingCredit(credit, record)) return
    const request = { ...scope, returnId: record.id, version: record.version, fingerprint: credit.fingerprint, confirmed: true as const }
    if (!isPostPurchaseReturnCreditRequest(request)) { setError('errors.invalidForm'); return }
    busy.current = 'post'
    lockRef.current?.(true)
    setActivity('post')
    setConfirmed(false)
    setError(null)
    try {
      const result = await purchaseReturnApi.postCredit(request)
      if (!mounted.current) return
      if (!matchingCredit(result, record) || !result.creditApplied) throw new Error('INVALID_RESPONSE')
      setCredit(result)
      setStale(false)
      onUpdated?.()
    } catch (failure: unknown) {
      if (mounted.current) {
        setCredit(null)
        setStale(true)
        setError(purchaseReturnErrorKey(failure))
      }
    } finally {
      busy.current = null
      if (mounted.current) { setActivity(null); lockRef.current?.(false) }
    }
  }

  if (!checkStock && !checkCredit) return null
  const lineNames = new Map(record.lines.map(line => [line.lineKey, line.productNameSnapshot]))
  return <section className={`${purchaseReturnUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`}>
    <h3 className="font-semibold">{t('sections.readiness')}</h3>
    <div className="flex flex-wrap gap-2">
      {checkStock && <button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-8! py-1!`} disabled={activity !== null} onClick={() => void check('stock')}><ClipboardCheck size={16} aria-hidden className="inline me-2"/>{t('actions.checkStock')}</button>}
      {checkCredit && <button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-8! py-1!`} disabled={activity !== null} onClick={() => void check('credit')}><Wallet size={16} aria-hidden className="inline me-2"/>{t('actions.checkCredit')}</button>}
    </div>
    {stale && <p role="status" className="text-sm text-content-secondary">{t('messages.recheckRequired')}</p>}
    <PurchaseReturnWorkflowFeedback loading={activity === 'stock' || activity === 'credit'} saving={activity === 'post'} error={error}/>
    {checkStock && stock && <div className="space-y-2 rounded-app-sm border border-line p-3 text-sm">
      <p className="font-semibold">{t('fields.stockReady')}: {t(stock.stockReady ? 'messages.yes' : 'messages.no')}</p>
      <UiTable density="compact" label={t('fields.stockReady')}>
<UiTableHead><tr><UiTh>{t('fields.product',{defaultValue:'Product'})}</UiTh><UiTh>{t('fields.stockReady')}</UiTh></tr></UiTableHead>
<tbody>{stock.items.map(item=><tr key={item.lineKey}><UiTd><UiCellText value={lineNames.get(item.lineKey)??'—'}/></UiTd><UiTd>{t(`stockIssues.${item.stockIssueCode}`)}</UiTd></tr>)}</tbody></UiTable>
      <p className="text-xs text-content-secondary">{t('messages.recheckStock')}</p>
    </div>}
    {checkCredit && credit && <div className="space-y-3 rounded-app-sm border border-line p-3 text-sm">
      <h4 className="font-semibold">{t('sections.credit')}</h4>
      <p role="status">{t(credit.creditApplied ? 'messages.creditPosted' : 'messages.creditPending')}{credit.journalCode && <> · <bdi>{credit.journalCode}</bdi></>}</p>
      <ul className="divide-y divide-line">{credit.currencies.map(item => <li key={item.currencyCode} className="flex flex-wrap justify-between gap-2 py-2">
        <bdi className="font-semibold">{formatDocumentMoney(item.returnTotalMinor,item.currencyCode,{[item.currencyCode]:record.currencyMinorUnits?.[item.currencyCode] ?? (credit.currencies.length === 1 ? credit.minorUnits : undefined)},minorLabel)}</bdi>
        <span>{t(item.supplierPayableAccountReady ? 'fields.payableReady' : 'fields.payableUnavailable')}</span></li>)}</ul>
      {credit.blockers.length > 0 && <ul className="list-disc ps-5">{credit.blockers.map(item => <li key={item}>{t(`blockers.${item}`)}</li>)}</ul>}
      {credit.financialPostingEnabled && !credit.creditApplied && credit.fingerprint && <fieldset disabled={activity !== null} className="space-y-2">
        <label className="flex items-start gap-2"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)}/>{t('messages.confirmCredit')}</label>
        <button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-8! py-1!`} disabled={!confirmed || activity !== null} onClick={() => void postCredit()}><ShieldCheck size={16} aria-hidden className="inline me-2"/>{t('actions.postCredit')}</button>
      </fieldset>}
    </div>}
  </section>
}

export default function PurchaseReturnReadinessPanel(props: PurchaseReturnReadinessPanelProps): React.JSX.Element {
  return <Content key={JSON.stringify([props.identityKey, props.scope.legalEntityId, props.scope.branchId, props.record.id, props.record.version, props.record.status, props.canCheckStock, props.canCheckCredit])} {...props}/>
}
