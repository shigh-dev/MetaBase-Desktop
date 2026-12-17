// src/renderer/src/features/sales/components/SalesCustomerPicker.tsx
import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronLeft, ChevronRight, RefreshCw, Search, UserPlus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PARTIES_METHODS, PARTY_PRIVACY_LEVELS, PARTY_STATUSES, isCreatePartyRequest, isPartyIdRequest, isPartyListRequest } from '../../../../../shared/contracts/parties'
import type { CreatePartyRequest, PartyListResult, PartyRecord, UpdatePartyRequest } from '../../../../../shared/contracts/parties'
import type { WorkspaceContextResult } from '../../../../../shared/contracts/workspace'
import { partiesApi, partiesErrorKey } from '../../parties/hooks/useParties'
import { ensurePartiesTranslations } from '../../parties/routes'
import { PARTIES_UI_PERMISSIONS as P } from '../../parties/navigation'

const PartyForm = lazy(() => import('../../parties/components/PartyForm'))

export interface SalesCustomerAccess {
  readonly tenantId: string
  readonly canView: boolean
  readonly canViewSensitive: boolean
  readonly canCreate: boolean
}

export function salesCustomerAccess(context: WorkspaceContextResult): SalesCustomerAccess {
  const has = (code: string): boolean => context.permissions.some(permission =>
    permission.scope === 'TENANT' && permission.code === code)
  const canView = has(P.VIEW)
  return { tenantId: context.tenant.id, canView, canViewSensitive: has(P.SENSITIVE_VIEW),
    canCreate: canView && has(P.MANAGE) && has(P.STATUS_MANAGE) }
}

interface Props {
  readonly access: SalesCustomerAccess
  readonly value: string
  readonly disabled: boolean
  readonly onChange: (id: string) => void
  readonly onValidated: (id: string) => void
  readonly requiresSensitiveView?: boolean
}

const copy = {
  fa: { customer: 'مشتری', choose: 'انتخاب مشتری', search: 'نام، کد یا شماره تماس', new: 'مشتری جدید',
    empty: 'مشتری مطابق جستجو یافت نشد.', loading: 'در حال دریافت مشتریان…', retry: 'تلاش دوباره',
    denied: 'مجوز مشاهده مشتریان (و در صندوق، مشاهده معلومات حساس) برای این عملیات لازم است.', restricted: 'ثبت مشتری فعال به مجوز ثبت و تغییر وضعیت اشخاص نیاز دارد.',
    invalid: 'مشتری فعال و مجاز نیست. مشتری دیگری انتخاب کنید.', failed: 'عملیات مشتری ناموفق بود.',
    pending: 'مشتری ثبت شد اما هنوز قابل انتخاب نیست. وضعیت آن را در مدیریت اشخاص بررسی کنید.',
    uncertain: 'نتیجه ثبت قطعی نیست. قبل از تلاش دوباره، مشتری را در فهرست اشخاص جستجو کنید.',
    created: 'مشتری ثبت شد.', close: 'بستن', clear: 'پاک کردن انتخاب', previous: 'قبلی', next: 'بعدی',
    page: 'صفحه', total: 'نتیجه', diagnostic: 'کپی کد خطا', required: 'مشتری فعال را انتخاب کنید.' },
  ps: { customer: 'پېرودونکی', choose: 'پېرودونکی وټاکئ', search: 'نوم، کوډ یا د اړیکې شمېره', new: 'نوی پېرودونکی',
    empty: 'له لټون سره برابر پېرودونکی ونه موندل شو.', loading: 'پېرودونکي ترلاسه کېږي…', retry: 'بیا هڅه',
    denied: 'د پېرودونکو د لیدلو (او په صندوق کې د حساسو معلوماتو د لیدلو) اجازه اړینه ده.', restricted: 'د فعال پېرودونکي ثبت د اشخاصو د ثبت او حالت بدلولو اجازه غواړي.',
    invalid: 'پېرودونکی فعال یا مجاز نه دی. بل پېرودونکی وټاکئ.', failed: 'د پېرودونکي عملیات ناکام شول.',
    pending: 'پېرودونکی ثبت شو خو لا د ټاکلو وړ نه دی. د اشخاصو په مدیریت کې یې حالت وګورئ.',
    uncertain: 'د ثبت پایله روښانه نه ده. له بیا هڅې مخکې د اشخاصو په لست کې یې ولټوئ.',
    created: 'پېرودونکی ثبت شو.', close: 'تړل', clear: 'ټاکنه پاکول', previous: 'مخکینی', next: 'بل',
    page: 'پاڼه', total: 'پایلې', diagnostic: 'د تېروتنې کوډ کاپي', required: 'فعال پېرودونکی وټاکئ.' },
  en: { customer: 'Customer', choose: 'Select customer', search: 'Name, code or phone', new: 'New customer',
    empty: 'No matching customers.', loading: 'Loading customers…', retry: 'Retry',
    denied: 'Customer viewing permission is required. Viewing sensitive customers requires separate authorization.', restricted: 'Creating an active customer requires party management and status permissions.',
    invalid: 'This customer is not active or accessible. Select another customer.', failed: 'Customer operation failed.',
    pending: 'Customer saved but not selectable. Check its status in Parties.',
    uncertain: 'The save outcome is uncertain. Search Parties before retrying.', created: 'Customer saved.',
    close: 'Close', clear: 'Clear selection', previous: 'Previous', next: 'Next', page: 'Page', total: 'results',
    diagnostic: 'Copy error code', required: 'Select an active customer.' }
} as const

const control = 'w-full min-w-0 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-content focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const action = 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-line px-2.5 text-sm hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const PAGE_SIZE = 25

function validParty(value: unknown, tenantId: string): value is PartyRecord {
  if (typeof value !== 'object' || value === null) return false
  const row = value as Partial<PartyRecord>
  return row.tenantId === tenantId && isPartyIdRequest({ partyId: row.id }) &&
    typeof row.code === 'string' && row.code.trim().length > 0 &&
    typeof row.displayName === 'string' && row.displayName.trim().length > 0 &&
    typeof row.isSensitive === 'boolean' && PARTY_PRIVACY_LEVELS.some(level => level === row.privacyLevel) &&
    PARTY_STATUSES.some(status => status === row.status) && Array.isArray(row.activeRoles) &&
    typeof row.version === 'number' && Number.isSafeInteger(row.version) && row.version > 0 && (row.primaryPhone == null || typeof row.primaryPhone === 'string')
}

function eligible(row: PartyRecord, access: SalesCustomerAccess): boolean {
  return row.tenantId === access.tenantId && row.status === 'ACTIVE' &&
    row.activeRoles?.includes('CUSTOMER') === true &&
    (access.canViewSensitive || (!row.isSensitive && row.privacyLevel === 'TENANT'))
}

function validatedList(result: PartyListResult, page: number, access: SalesCustomerAccess): boolean {
  return !!result && Array.isArray(result.items) && result.page === page && result.pageSize === PAGE_SIZE &&
    Number.isSafeInteger(result.total) && result.total >= result.items.length && result.items.length <= PAGE_SIZE &&
    result.items.every(item => validParty(item, access.tenantId) && eligible(item, access)) &&
    new Set(result.items.map(item => item.id)).size === result.items.length
}

type Failure = { readonly method: string; readonly code: string }
function failure(method: string, error: unknown): Failure {
  const local = error instanceof Error ? error.message : ''
  return { method, code: ['INVALID_PARTIES_RESPONSE', 'CUSTOMER_NOT_ELIGIBLE'].includes(local)
    ? local : partiesErrorKey(error).replace(/^errors\./, '') }
}

function ErrorNotice({ error, text, copyLabel }: { readonly error: Failure; readonly text: string;
  readonly copyLabel: string }): React.JSX.Element {
  const [copyFailed, setCopyFailed] = useState(false)
  const diagnostic = `${error.method} · ${error.code}`
  return <div role="alert" className="space-y-1 rounded-app-sm border border-line p-2 text-sm text-danger">
    <p>{text}</p><p dir="ltr" className="break-all text-xs">{diagnostic}</p>
    <button type="button" className={action} onClick={() => {
      if (!navigator.clipboard) { setCopyFailed(true); return }
      void navigator.clipboard.writeText(diagnostic).then(() => setCopyFailed(false)).catch(() => setCopyFailed(true))
    }}>{copyLabel}</button>
    {copyFailed && <input className={control} readOnly dir="ltr" value={diagnostic} onFocus={event => event.currentTarget.select()}/>}
  </div>
}

type ListState = { readonly key: string; readonly result: PartyListResult | null; readonly error: Failure | null }
type SelectionState = { readonly key: string; readonly row: PartyRecord | null; readonly error: Failure | null }

export default function SalesCustomerPicker({ access, value, disabled, onChange, onValidated,
  requiresSensitiveView = false }: Props): React.JSX.Element {
  const { i18n, t } = useTranslation('parties')
  const language = i18n.language.startsWith('en') ? 'en' : i18n.language.startsWith('ps') ? 'ps' : 'fa'
  const labels = copy[language]
  const id = useId()
  const allowed = access.canView && (!requiresSensitiveView || access.canViewSensitive)
  const canCreate = allowed && access.canCreate
  const { tenantId, canViewSensitive } = access
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [listing, setListing] = useState<ListState | null>(null)
  const [selection, setSelection] = useState<SelectionState | null>(null)
  const [selectionRevision, setSelectionRevision] = useState(0)
  const [modal, setModal] = useState(false)
  const [saving, setSaving] = useState(false)
  const [createError, setCreateError] = useState<Failure | null>(null)
  const [uncertain, setUncertain] = useState(false)
  const [notice, setNotice] = useState('')
  const alive = useRef(false)
  const savingRef = useRef(false)
  const dialog = useRef<HTMLDialogElement | null>(null)
  const currentAccess = useRef({ allowed, canCreate, tenantId, canViewSensitive })
  currentAccess.current = { allowed, canCreate, tenantId, canViewSensitive }
  const normalized = search.normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, 120)
  const listKey = JSON.stringify([tenantId, canViewSensitive, normalized, page, revision])
  const selectedKey = JSON.stringify([tenantId, canViewSensitive, value, selectionRevision])
  const currentList = listing?.key === listKey ? listing : null
  const currentSelection = selection?.key === selectedKey ? selection : null
  const selected = allowed ? currentSelection?.row ?? null : null
  const result = allowed ? currentList?.result ?? null : null

  useEffect(() => {
    ensurePartiesTranslations()
    alive.current = true
    return () => { alive.current = false }
  }, [])

  useEffect(() => {
    onValidated('')
    if (!allowed || !value) return
    let active = true
    const lookupAccess: SalesCustomerAccess = { tenantId, canView: true, canViewSensitive, canCreate: false }
    void partiesApi.get({ partyId: value }).then(row => {
      if (!active) return
      if (!validParty(row, tenantId) || row.id !== value || !eligible(row, lookupAccess)) {
        throw new Error('CUSTOMER_NOT_ELIGIBLE')
      }
      setSelection({ key: selectedKey, row, error: null })
      onValidated(row.id)
    }).catch((error: unknown) => {
      if (!active) return
      setSelection({ key: selectedKey, row: null, error: failure(PARTIES_METHODS.GET, error) })
      onValidated('')
    })
    return () => { active = false }
  }, [allowed, tenantId, canViewSensitive, value, selectedKey, onValidated])

  useEffect(() => {
    if (!allowed || !open) return
    let active = true
    const lookupAccess: SalesCustomerAccess = { tenantId, canView: true, canViewSensitive, canCreate: false }
    const timer = window.setTimeout(() => {
      const query = { page, pageSize: PAGE_SIZE, search: normalized, status: 'ACTIVE', role: 'CUSTOMER' } as const
      if (!isPartyListRequest(query)) {
        setListing({ key: listKey, result: null, error: failure(PARTIES_METHODS.LIST, new Error('INVALID_REQUEST')) })
        return
      }
      void partiesApi.list(query).then(rows => {
        if (!active) return
        if (!validatedList(rows, page, lookupAccess)) throw new Error('INVALID_PARTIES_RESPONSE')
        setListing({ key: listKey, result: rows, error: null })
      }).catch((error: unknown) => {
        if (active) setListing({ key: listKey, result: null, error: failure(PARTIES_METHODS.LIST, error) })
      })
    }, 250)
    return () => { active = false; window.clearTimeout(timer) }
  }, [allowed, open, tenantId, canViewSensitive, normalized, page, listKey])

  useEffect(() => {
    const element = dialog.current
    if (!modal || !canCreate || !element) return
    element.showModal()
    return () => { if (element.open) element.close() }
  }, [modal, canCreate])

  useEffect(() => {
    if (!canCreate) setModal(false)
  }, [canCreate])

  function choose(row: PartyRecord): void {
    if (!allowed || disabled || !eligible(row, access)) return
    onValidated('')
    setSelectionRevision(previous => previous + 1)
    onChange(row.id)
    setOpen(false)
    setNotice('')
  }

  function closeCreate(): void {
    if (savingRef.current) return
    if (uncertain) {
      setNotice(labels.uncertain)
      setOpen(true)
      setRevision(previous => previous + 1)
    }
    setModal(false)
  }

  function startCreate(): void {
    if (!canCreate || disabled || savingRef.current) return
    setCreateError(null); setUncertain(false); setNotice(''); setModal(true)
  }

  async function saveCustomer(request: CreatePartyRequest | UpdatePartyRequest): Promise<void> {
    if (!canCreate || disabled || savingRef.current || uncertain) throw new Error('ACCESS_DENIED')
    if (!isCreatePartyRequest(request) || request.roleTypes.length !== 1 || request.roleTypes[0] !== 'CUSTOMER') {
      setCreateError(failure(PARTIES_METHODS.CREATE, new Error('INVALID_REQUEST')))
      throw new Error('INVALID_REQUEST')
    }
    savingRef.current = true; setSaving(true); setCreateError(null)
    try {
      const saved = await partiesApi.create(request)
      if (!validParty(saved, tenantId) || !saved.activeRoles?.includes('CUSTOMER')) throw new Error('INVALID_PARTIES_RESPONSE')
      if (!alive.current || currentAccess.current.tenantId !== tenantId || !currentAccess.current.allowed) return
      setRevision(previous => previous + 1)
      setPage(1); setSearch(''); setModal(false)
      if (eligible(saved, { ...access, canViewSensitive: currentAccess.current.canViewSensitive })) {
        choose(saved)
        setNotice(labels.created)
      } else {
        setNotice(labels.pending)
      }
    } catch (error: unknown) {
      if (alive.current) {
        const diagnostic = failure(PARTIES_METHODS.CREATE, error)
        setCreateError(diagnostic)
        if (!['INVALID_REQUEST', 'INVALID_PAYLOAD', 'ACCESS_DENIED', 'AUTH_REQUIRED', 'SETUP_REQUIRED', 'CONFLICT', 'RATE_LIMITED', 'BUSY'].includes(diagnostic.code)) {
          setUncertain(true)
        }
      }
      throw error
    } finally {
      savingRef.current = false
      if (alive.current) setSaving(false)
    }
  }

  const initialName = /[\p{L}]/u.test(normalized) && !/^PTY-/i.test(normalized) ? normalized : ''
  const showFailure = (error: Failure): React.JSX.Element => <ErrorNotice error={error}
    text={error.code === 'CUSTOMER_NOT_ELIGIBLE' ? labels.invalid : `${labels.failed} ${t(`errors.${error.code}`, { defaultValue: '' })}`}
    copyLabel={labels.diagnostic}/>

  return <div className="min-w-0 space-y-2">
    <div className="flex items-center justify-between gap-2">
      <span className="text-sm font-medium" id={`${id}-label`}>{labels.customer} *</span>
      {canCreate && <button type="button" className={action} disabled={disabled || saving} onClick={startCreate}
        title={labels.new}><UserPlus size={16} aria-hidden="true"/>{labels.new}</button>}
    </div>
    {!allowed ? <p role="alert" className="text-xs text-danger">{labels.denied} (ACCESS_DENIED)</p> : <>
      <div className="flex gap-1">
        <button type="button" className={`${control} flex items-center justify-between gap-2 text-start`} disabled={disabled}
          aria-labelledby={`${id}-label ${id}-selection`} aria-expanded={open} aria-controls={`${id}-options`}
          onClick={() => {setOpen(previous => !previous); setRevision(previous => previous + 1)}}>
          <span id={`${id}-selection`} className="min-w-0 truncate">{selected ? `${selected.displayName} · ${selected.code}` : value && !currentSelection ? labels.loading : labels.choose}</span>
          <ChevronDown size={16} aria-hidden="true"/>
        </button>
        {!!value && <button type="button" disabled={disabled} className={action} title={labels.clear} aria-label={labels.clear}
          onClick={() => {onValidated(''); onChange(''); setNotice('')}}><X size={16} aria-hidden="true"/></button>}
      </div>
      {!value && !open && <p className="text-xs text-content-secondary">{labels.required}</p>}
      {selected?.primaryPhone && <p dir="ltr" className="text-start text-xs text-content-secondary">{selected.primaryPhone}</p>}
      {currentSelection?.error && value && <>{showFailure(currentSelection.error)}
        <button type="button" className={action} disabled={disabled} onClick={() => {onValidated(''); setSelectionRevision(previous => previous + 1)}}>
          <RefreshCw size={14} aria-hidden="true"/>{labels.retry}</button></>}
      {open && <section id={`${id}-options`} aria-labelledby={`${id}-label`} className="mb-panel space-y-2 rounded-app-md border border-line bg-surface p-2">
        <div className="flex items-center gap-2"><Search size={16} aria-hidden="true"/>
          <input className={control} maxLength={120} value={search} placeholder={labels.search} aria-label={labels.search}
            disabled={disabled} onKeyDown={event => { if (event.key === 'Enter') event.preventDefault() }}
            onChange={event => {setSearch(event.target.value); setPage(1)}}/>
        </div>
        {!currentList && <p role="status" className="text-xs text-content-secondary">{labels.loading}</p>}
        {currentList?.error && <>{showFailure(currentList.error)}<button type="button" className={action} disabled={disabled}
          onClick={() => setRevision(previous => previous + 1)}><RefreshCw size={14} aria-hidden="true"/>{labels.retry}</button></>}
        {result && <>
          <div className="max-h-60 space-y-1 overflow-y-auto">
            {result.items.map(row => <button key={row.id} type="button" disabled={disabled} aria-pressed={value === row.id}
              className={`block w-full rounded-app-sm border border-line px-2 py-2 text-start hover:bg-surface-secondary ${value === row.id ? 'bg-brand-soft! text-brand!' : 'text-content'}`}
              onClick={() => choose(row)}><span className="block truncate text-sm font-medium">{row.displayName}</span>
              <span className="block text-xs text-content-secondary" dir="auto">{row.code}{row.primaryPhone ? ` · ${row.primaryPhone}` : ''}</span></button>)}
          </div>
          {result.items.length === 0 && <div className="space-y-2"><p className="text-sm text-content-secondary">{labels.empty}</p>
            {canCreate && <button type="button" className={action} disabled={disabled} onClick={startCreate}><UserPlus size={16} aria-hidden="true"/>{labels.new}</button>}</div>}
          <div className="flex items-center justify-between gap-2 text-xs text-content-secondary">
            <button type="button" className={action} disabled={disabled || page === 1} onClick={() => setPage(previous => previous - 1)}
              title={labels.previous} aria-label={labels.previous}>{language === 'en' ? <ChevronLeft size={16}/> : <ChevronRight size={16}/>}</button>
            <span>{labels.page} {page} · {result.total} {labels.total}</span>
            <button type="button" className={action} disabled={disabled || page >= 1_000_000 || page * PAGE_SIZE >= result.total}
              onClick={() => setPage(previous => previous + 1)} title={labels.next} aria-label={labels.next}>{language === 'en' ? <ChevronRight size={16}/> : <ChevronLeft size={16}/>}</button>
          </div>
        </>}
      </section>}
      {!canCreate && <p className="text-xs text-content-secondary">{labels.restricted}</p>}
      {!!notice && <p role="status" className="text-xs text-content">{notice}</p>}
    </>}
    {modal && canCreate && createPortal(<dialog ref={dialog} aria-labelledby={`${id}-modal-title`} dir={language === 'en' ? 'ltr' : 'rtl'}
      className="fixed inset-0 m-auto max-h-[85vh] w-[min(95vw,36rem)] overflow-y-auto rounded-app-lg border border-line bg-surface p-4 text-content shadow-xl backdrop:bg-black/50"
      onSubmit={event => event.stopPropagation()} onCancel={event => {event.preventDefault(); closeCreate()}}>
      <div className="mb-3 flex items-center justify-between gap-2"><h2 className="text-lg font-semibold" id={`${id}-modal-title`}>{labels.new}</h2>
        <button type="button" disabled={saving} className={action} title={labels.close} aria-label={labels.close} onClick={closeCreate}><X size={18} aria-hidden="true"/></button></div>
      {createError && <div className="mb-3">{showFailure(createError)}{uncertain && <p role="alert" className="text-sm text-danger">{labels.uncertain}</p>}</div>}
      <Suspense fallback={<p role="status" className="text-sm text-content-secondary">{labels.loading}</p>}>
      <PartyForm party={null} customerOnly initialName={initialName} canViewSensitive={false} canManageSensitive={false}
        saving={saving} submitDisabled={uncertain} onSave={saveCustomer} onCancel={closeCreate}/>
      </Suspense>
    </dialog>, document.body)}
  </div>
}
