// src/renderer/src/features/parties/components/PartyAccountManager.tsx

import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'

import { Landmark, Plus, Pencil, RefreshCw, ChevronLeft, ChevronRight } from 'lucide-react'

import { useTranslation } from 'react-i18next'

import {
  PARTY_ACCOUNT_METHODS,
  PARTY_ACCOUNT_TYPES,
  PARTY_ACCOUNT_STATUSES,
  isCreatePartyAccountRequest,
  isUpdatePartyAccountRequest,
  partyMinorToDecimal
} from '../../../../../shared/contracts/party-accounts'

import type {
  PartyAccountType,
  PartyAccountStatus,
  PartyAccountMutableStatus,
  PartyAccountRecord,
  PartyAccountListResult,
  PartyAccountOptions,
  PartyAccountValues
} from '../../../../../shared/contracts/party-accounts'

import { partiesErrorKey } from '../hooks/useParties'

import {
  PartyField,
  PartyFormActions,
  partyInputClass,
  partyButtonClass,
  partyPrimaryClass,
  partyFormClass,
  partyRowClass,
  partyChanges,
  optionalPartyText,
  canWritePartySection
} from './PartySectionPanel'

import type { PartySectionProps } from './PartySectionPanel'

interface Props extends PartySectionProps {
  readonly legalEntityIds: readonly string[]
}

type Draft = {
  legalEntityId: string
  accountType: PartyAccountType | ''
  currencyCode: string
  name: string
  description: string
  internalNotes: string
  allowPartialSettlement: boolean
  allowOverpayment: boolean
  requireCreditApproval: boolean
}

type Editor = 'new' | PartyAccountRecord | null

type ListSnapshot = {
  key: string
  items: readonly PartyAccountRecord[]
  total: number
  pending: boolean
  loaded: boolean
  error: string | null
}

const transitions: Record<PartyAccountStatus, readonly PartyAccountMutableStatus[]> = {
  ACTIVE: ['ON_HOLD', 'SUSPENDED'],
  ON_HOLD: ['ACTIVE', 'SUSPENDED'],
  SUSPENDED: ['ACTIVE', 'ON_HOLD'],
  CLOSED: [],
  ARCHIVED: []
}

const pageSize = 20

function blank(): Draft {
  return {
    legalEntityId: '',
    accountType: '',
    currencyCode: '',

    name: '',
    description: '',
    internalNotes: '',

    allowPartialSettlement: true,
    allowOverpayment: false,
    requireCreditApproval: false
  }
}

function draftOf(row: PartyAccountRecord): Draft {
  return {
    legalEntityId: row.legalEntityId,
    accountType: row.accountType,
    currencyCode: row.currencyCode,

    name: row.name ?? '',
    description: row.description ?? '',
    internalNotes: row.internalNotes ?? '',

    allowPartialSettlement: row.allowPartialSettlement,
    allowOverpayment: row.allowOverpayment,
    requireCreditApproval: row.requireCreditApproval
  }
}

function valuesOf(draft: Draft): PartyAccountValues {
  return {
    name: optionalPartyText(draft.name),
    description: optionalPartyText(draft.description),
    internalNotes: optionalPartyText(draft.internalNotes),

    allowPartialSettlement: draft.allowPartialSettlement,
    allowOverpayment: draft.allowOverpayment,
    requireCreditApproval: draft.requireCreditApproval
  }
}

function clearOnError(key: string): boolean {
  return [
    'errors.ACCESS_DENIED',
    'errors.AUTH_REQUIRED',
    'errors.SETUP_REQUIRED',
    'errors.INVALID_REQUEST'
  ].includes(key)
}

function AccountsContent(props: Props): React.JSX.Element {
  const { party } = props
  const entityKey = JSON.stringify(props.legalEntityIds)
  const legalEntityIds = useMemo(() => JSON.parse(entityKey) as string[], [entityKey])
  const { t, i18n } = useTranslation('parties')

  const canSuspend =
    canWritePartySection(props) && props.canManageSensitive && props.canViewSensitive

  const canWrite = canSuspend && party.status === 'ACTIVE'

  const [page, setPage] = useState(1)

  const [status, setStatus] = useState<PartyAccountStatus | 'ALL'>('ALL')

  const [type, setType] = useState<PartyAccountType | 'ALL'>('ALL')

  const [revision, setRevision] = useState(0)

  const [snapshot, setSnapshot] = useState<ListSnapshot | null>(null)

  const [options, setOptions] = useState<PartyAccountOptions | null>(null)

  const [optionsLoading, setOptionsLoading] = useState(false)

  const [optionsError, setOptionsError] = useState<string | null>(null)

  const [optionsRevision, setOptionsRevision] = useState(0)

  const [editor, setEditor] = useState<Editor>(null)

  const [draft, setDraft] = useState<Draft>(blank)

  const [saving, setSaving] = useState(false)

  const [error, setError] = useState<string | null>(null)

  const [notice, setNotice] = useState<string | null>(null)

  const lock = useRef(false)

  const key = JSON.stringify([props.identityKey, party.tenantId, party.id, page, status, type])

  const keyRef = useRef(key)
  keyRef.current = key

  const alive = useRef(true)

  useEffect(() => {
    alive.current = true

    return () => {
      alive.current = false
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    setSnapshot((previous) =>
      previous?.key === key && previous.loaded
        ? {
            ...previous,
            pending: true,
            error: null
          }
        : {
            key,
            items: [],
            total: 0,
            pending: true,
            loaded: false,
            error: null
          }
    )

    void window.api.rpc
      .invoke<PartyAccountListResult>(PARTY_ACCOUNT_METHODS.LIST, {
        partyId: party.id,
        page,
        pageSize,
        status,
        accountType: type
      })
      .then((result) => {
        if (cancelled || keyRef.current !== key) return

        if (
          !result ||
          !Array.isArray(result.items) ||
          result.items.length > pageSize ||
          !Number.isSafeInteger(result.total) ||
          result.total < 0 ||
          result.page !== page ||
          result.pageSize !== pageSize ||
          !result.items.every(
            (row) =>
              row &&
              row.partyId === party.id &&
              row.tenantId === party.tenantId &&
              PARTY_ACCOUNT_TYPES.includes(row.accountType) &&
              PARTY_ACCOUNT_STATUSES.includes(row.status) &&
              Number.isSafeInteger(row.version) &&
              row.version > 0 &&
              /^-?(0|[1-9][0-9]*)$/.test(row.openingBalanceMinor)
          )
        ) {
          throw new Error('INVALID_REQUEST')
        }

        setSnapshot({
          key,
          items: result.items,
          total: result.total,
          pending: false,
          loaded: true,
          error: null
        })

        const last = Math.max(1, Math.ceil(result.total / pageSize))

        if (page > last) {
          setPage(last)
        }
      })
      .catch((caught: unknown) => {
        if (cancelled || keyRef.current !== key) return

        const errorKey = partiesErrorKey(caught)

        setSnapshot((previous) => {
          const keep = !clearOnError(errorKey) && previous?.key === key && previous.loaded

          return {
            key,
            items: keep ? previous.items : [],
            total: keep ? previous.total : 0,
            pending: false,
            loaded: Boolean(keep),
            error: errorKey
          }
        })
      })

    return () => {
      cancelled = true
    }
  }, [key, party.id, party.tenantId, page, status, type, revision])

  const creatingAccount = editor === 'new'

  useEffect(() => {
    if (!canWrite || !creatingAccount) {
      setOptions(null)
      setOptionsLoading(false)
      setOptionsError(null)

      return
    }

    let cancelled = false

    setOptions(null)
    setOptionsLoading(true)
    setOptionsError(null)

    void window.api.rpc
      .invoke<PartyAccountOptions>(PARTY_ACCOUNT_METHODS.OPTIONS, {
        partyId: party.id
      })
      .then((result) => {
        if (cancelled) return

        if (
          !result ||
          !Array.isArray(result.entities) ||
          !Array.isArray(result.currencies) ||
          !Array.isArray(result.accountTypes) ||
          !result.accountTypes.every((value) => PARTY_ACCOUNT_TYPES.includes(value)) ||
          !result.entities.every(
            (row) =>
              row &&
              typeof row.id === 'string' &&
              typeof row.name === 'string' &&
              (row.defaultCurrencyCode === null || typeof row.defaultCurrencyCode === 'string')
          ) ||
          !result.currencies.every(
            (row) =>
              row &&
              /^[A-Z]{3}$/.test(row.code) &&
              typeof row.name === 'string' &&
              Number.isSafeInteger(row.minorUnits) &&
              row.minorUnits >= 0 &&
              row.minorUnits <= 9
          )
        ) {
          throw new Error('INVALID_REQUEST')
        }

        setOptions(result)
        const allowed = result.entities.filter((row) => legalEntityIds.includes(row.id))
        const entity = allowed.length === 1 ? allowed[0] : null
        setDraft((current) => ({
          ...current,
          legalEntityId: allowed.some((row) => row.id === current.legalEntityId) ? current.legalEntityId : entity?.id ?? '',
          accountType: current.accountType && result.accountTypes.includes(current.accountType) ? current.accountType : result.accountTypes.length === 1 ? result.accountTypes[0] : '',
          currencyCode: result.currencies.some((row) => row.code === current.currencyCode) ? current.currencyCode : result.currencies.some((row) => row.code === entity?.defaultCurrencyCode) ? entity?.defaultCurrencyCode ?? '' : ''
        }))
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setOptions(null)
          setOptionsError(partiesErrorKey(caught))
        }
      })
      .finally(() => {
        if (!cancelled) {
          setOptionsLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [party.id, canWrite, creatingAccount, optionsRevision, legalEntityIds])

  const current = snapshot?.key === key ? snapshot : null

  const rows = current?.items ?? []

  const total = current?.total ?? 0

  const loading = current === null || (current.pending && !current.loaded)

  const refreshing = current?.pending === true && current.loaded

  const blocked = loading || refreshing || saving || Boolean(current?.error)

  const entities = (options?.entities ?? []).filter((row) => legalEntityIds.includes(row.id))

  const currencies = options?.currencies ?? []

  const accountTypes = options?.accountTypes ?? []

  const canCreate =
    canWrite &&
    !optionsLoading &&
    !optionsError &&
    entities.length > 0 &&
    currencies.length > 0 &&
    accountTypes.length > 0

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const language = i18n.language.startsWith('en')
    ? 'en'
    : i18n.language.startsWith('ps')
      ? 'ps'
      : 'fa'

  const labels = {
    fa: {
      entity: 'شرکت',
      currency: 'ارز',
      automatic: 'هنگام ذخیره تعیین می‌شود',
      advanced: 'تنظیمات مالی (اختیاری)',
      opening: 'مانده افتتاحیه',
      select: 'انتخاب کنید',
      role: 'ابتدا نقش تجاری مرتبط را فعال کنید.',
      noCurrency: 'هیچ ارز فعالی برای ثبت حساب موجود نیست.'
    },

    ps: {
      entity: 'شرکت',
      currency: 'اسعار',
      automatic: 'د خوندي کولو پر مهال ټاکل کېږي',
      advanced: 'مالي تنظیمات (اختیاري)',
      opening: 'پرانیستونکې پاتې شونې',
      select: 'وټاکئ',
      role: 'لومړی اړوند سوداګریز رول فعال کړئ.',
      noCurrency: 'د حساب لپاره فعال اسعار نشته.'
    },

    en: {
      entity: 'Company',
      currency: 'Currency',
      automatic: 'Assigned on save',
      advanced: 'Financial settings (optional)',
      opening: 'Opening balance',
      select: 'Select',
      role: 'Activate the relevant business role first.',
      noCurrency: 'No active currency is available.'
    }
  }[language]

  const Previous = language === 'en' ? ChevronLeft : ChevronRight

  const Next = language === 'en' ? ChevronRight : ChevronLeft

  function refresh(): void {
    setSnapshot((previous) =>
      previous?.key === key
        ? {
            ...previous,
            pending: true,
            error: null
          }
        : previous
    )

    setRevision((value) => value + 1)
  }

  function reload(): void {
    refresh()
    if (creatingAccount) {
      setOptionsLoading(true)
      setOptionsRevision((value) => value + 1)
    }
  }

  function writable(row: PartyAccountRecord): boolean {
    return (
      canWrite && !row.isSystemProtected && row.status !== 'CLOSED' && row.status !== 'ARCHIVED'
    )
  }

  function open(row: PartyAccountRecord | null): void {
    if (blocked || (row ? !writable(row) : !canWrite)) return

    setError(null)
    setNotice(null)

    if (row) {
      setDraft(draftOf(row))
      setEditor(row)

      return
    }

    setOptions(null)
    setOptionsError(null)
    setDraft(blank())
    setEditor('new')
  }

  function change<K extends keyof Draft>(field: K, value: Draft[K]): void {
    setDraft((previous) => ({
      ...previous,
      [field]: value
    }))

    setError(null)
    setNotice(null)
  }

  async function execute(
    operation: () => Promise<PartyAccountRecord>,
    message: string
  ): Promise<void> {
    if (blocked || lock.current) return

    lock.current = true

    setSaving(true)
    setError(null)
    setNotice(null)

    try {
      const result = await operation()

      if (!alive.current) return

      if (
        !result ||
        result.partyId !== party.id ||
        result.tenantId !== party.tenantId ||
        !Number.isSafeInteger(result.version) ||
        result.version < 1
      ) {
        throw new Error('INVALID_REQUEST')
      }

      setEditor(null)
      setNotice(message)

      refresh()
    } catch (caught: unknown) {
      if (!alive.current) return

      const errorKey = partiesErrorKey(caught)

      setError(errorKey)

      if (clearOnError(errorKey)) {
        setEditor(null)
        setSnapshot(null)
      }

      refresh()
    } finally {
      lock.current = false

      if (alive.current) {
        setSaving(false)
      }
    }
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (!editor || !canWrite || blocked || lock.current) return

    const values = valuesOf(draft)

    if (editor === 'new') {
      if (
        !canCreate ||
        !entities.some((row) => row.id === draft.legalEntityId) ||
        !currencies.some((row) => row.code === draft.currencyCode) ||
        !draft.accountType ||
        !accountTypes.includes(draft.accountType)
      ) {
        setError('errors.INVALID_PAYLOAD')

        return
      }

      const request = {
        ...values,
        partyId: party.id,
        legalEntityId: draft.legalEntityId,
        currencyCode: draft.currencyCode,
        accountType: draft.accountType
      }

      if (!isCreatePartyAccountRequest(request)) {
        setError('errors.INVALID_PAYLOAD')

        return
      }

      await execute(
        () => window.api.rpc.invoke<PartyAccountRecord>(PARTY_ACCOUNT_METHODS.CREATE, request),
        'accounts.messages.created'
      )
    } else {
      if (!writable(editor)) return

      const changes = partyChanges(valuesOf(draftOf(editor)), values)

      if (!Object.keys(changes).length) {
        setNotice('accounts.messages.noChanges')

        return
      }

      const request = {
        partyId: party.id,
        partyAccountId: editor.id,
        version: editor.version,
        changes
      }

      if (!isUpdatePartyAccountRequest(request)) {
        setError('errors.INVALID_PAYLOAD')

        return
      }

      await execute(
        () => window.api.rpc.invoke<PartyAccountRecord>(PARTY_ACCOUNT_METHODS.UPDATE, request),
        'accounts.messages.updated'
      )
    }
  }

  async function changeStatus(
    row: PartyAccountRecord,
    next: PartyAccountMutableStatus
  ): Promise<void> {
    if (
      !canSuspend ||
      row.isSystemProtected ||
      blocked ||
      lock.current ||
      !transitions[row.status].includes(next) ||
      (next === 'ACTIVE' && !canWrite)
    )
      return

    if (
      !window.confirm(
        t('accounts.messages.confirmStatus', {
          status: t(`accounts.statuses.${next}`)
        })
      )
    )
      return

    await execute(
      () =>
        window.api.rpc.invoke<PartyAccountRecord>(PARTY_ACCOUNT_METHODS.STATUS, {
          partyId: party.id,
          partyAccountId: row.id,
          version: row.version,
          status: next
        }),
      'accounts.messages.statusChanged'
    )
  }

  function amount(row: PartyAccountRecord): string {
    try {
      if (row.currencyMinorUnits === undefined) {
        throw new Error('UNKNOWN_SCALE')
      }

      return `${partyMinorToDecimal(
        row.openingBalanceMinor,
        row.currencyMinorUnits
      )} ${row.currencyCode}`
    } catch {
      return '—'
    }
  }

  const editorVisible = canWrite && editor !== null && (editor === 'new' || writable(editor))

  const flags = ['allowPartialSettlement', 'allowOverpayment', 'requireCreditApproval'] as const

  return (
    <section
      aria-busy={loading || refreshing || saving}
      className="mb-panel space-y-3 rounded-app-md border border-line bg-surface p-3 sm:p-4"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div>
<h2 className="flex items-center gap-2 text-base font-semibold text-content"><Landmark size={18} aria-hidden="true" />{t('sections.accounts')}</h2>

          <p className="mt-1 text-xs text-content-secondary">
            {t('accounts.messages.total', {
              count: total
            })}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={partyButtonClass}
            disabled={loading || refreshing || saving || optionsLoading}
            onClick={reload}
            aria-label={t('actions.refresh')}
            title={t('actions.refresh')}
          >
            <RefreshCw size={16} className={refreshing ? 'opacity-50' : ''} aria-hidden="true" />
          </button>

          {canWrite && !editorVisible && (
            <button
              type="button"
              className={partyPrimaryClass}
              disabled={blocked}
              onClick={() => open(null)}
            >
              <Plus size={16} aria-hidden="true" />

              {t('accounts.actions.add')}
            </button>
          )}
        </div>
      </header>

      <div aria-live="polite" className="empty:hidden text-xs">
        {error || current?.error || optionsError ? (
          <p role="alert" className="text-danger">
            {t(error ?? current?.error ?? optionsError ?? 'errors.INTERNAL_ERROR')}
          </p>
        ) : notice ? (
          <p className="text-success dark:text-emerald-300">{t(notice)}</p>
        ) : null}
      </div>

      {canWrite && options && !optionsLoading && !canCreate && (
        <p className="text-xs text-content-secondary">
          {entities.length === 0
            ? t('accounts.messages.selectEntity')
            : accountTypes.length === 0
              ? labels.role
              : labels.noCurrency}
        </p>
      )}

      {editorVisible && (
        <form onSubmit={(event) => void save(event)} className={partyFormClass}>
          <h3 className="text-sm font-semibold text-content">
            {t(editor === 'new' ? 'accounts.actions.add' : 'accounts.actions.edit')}
          </h3>

          {editor === 'new' && (optionsLoading || (!options && !optionsError)) && <p role="status" className="text-xs text-content-secondary">{t('accounts.messages.loading')}</p>}
          <fieldset disabled={saving || (editor === 'new' && !canCreate)} className="space-y-3 disabled:opacity-60">
            <div className="grid gap-3 sm:grid-cols-2">
              <PartyField label={t('accounts.fields.accountCode')}>
                <input
                  readOnly
                  className={partyInputClass}
                  value={editor === 'new' ? labels.automatic : editor.accountCode}
                />
              </PartyField>

              <PartyField label={`${t('accounts.fields.accountType')} *`}>
                {editor === 'new' ? (
                  <select
                    required
                    className={partyInputClass}
                    value={draft.accountType}
                    onChange={(event) =>
                      change('accountType', event.target.value as PartyAccountType | '')
                    }
                  >
                    <option value="">{labels.select}</option>

                    {accountTypes.map((item) => (
                      <option key={item} value={item}>
                        {t(`accounts.types.${item}`)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    readOnly
                    className={partyInputClass}
                    value={t(`accounts.types.${editor.accountType}`)}
                  />
                )}
              </PartyField>

              <PartyField label={`${labels.entity} *`}>
                {editor === 'new' ? (
                  <select
                    required
                    className={partyInputClass}
                    value={draft.legalEntityId}
                    onChange={(event) => {
                      const entity = entities.find((row) => row.id === event.target.value)

                      setDraft((previous) => ({
                        ...previous,

                        legalEntityId: entity?.id ?? '',

                        currencyCode: entity?.defaultCurrencyCode ?? ''
                      }))

                      setError(null)
                    }}
                  >
                    <option value="">{labels.select}</option>

                    {entities.map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    readOnly
                    className={partyInputClass}
                    value={editor.legalEntityName ?? '—'}
                  />
                )}
              </PartyField>

              <PartyField label={`${labels.currency} *`}>
                {editor === 'new' ? (
                  <select
                    required
                    dir="ltr"
                    className={partyInputClass}
                    value={draft.currencyCode}
                    onChange={(event) => change('currencyCode', event.target.value)}
                  >
                    <option value="">{labels.select}</option>

                    {currencies.map((row) => (
                      <option key={row.code} value={row.code}>
                        {row.code} — {row.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    readOnly
                    dir="ltr"
                    className={partyInputClass}
                    value={editor.currencyCode}
                  />
                )}
              </PartyField>
            </div>

            <PartyField label={t('accounts.fields.name')}>
              <input
                maxLength={160}
                className={partyInputClass}
                value={draft.name}
                placeholder={t('accounts.fields.name')}
                onChange={(event) => change('name', event.target.value)}
              />
            </PartyField>

            <PartyField label={t('accounts.fields.description')}>
              <textarea
                rows={3}
                maxLength={1000}
                className={`${partyInputClass} py-2.5`}
                value={draft.description}
                placeholder={t('accounts.fields.description')}
                onChange={(event) => change('description', event.target.value)}
              />
            </PartyField>

            <details className="rounded-app-sm border border-line bg-surface p-3">
              <summary className="cursor-pointer text-sm font-semibold text-content">
                {labels.advanced}
              </summary>

              <div className="mt-3 space-y-3">
                {flags.map((flag) => (
                  <label key={flag} className="flex items-center gap-2 text-sm text-content">
                    <input
                      type="checkbox"
                      className="size-4 accent-brand"
                      checked={draft[flag]}
                      onChange={(event) => change(flag, event.target.checked)}
                    />

                    {t(`accounts.fields.${flag}`)}
                  </label>
                ))}

                <PartyField label={t('accounts.fields.internalNotes')}>
                  <textarea
                    rows={3}
                    maxLength={2000}
                    className={`${partyInputClass} py-2.5`}
                    value={draft.internalNotes}
                    onChange={(event) => change('internalNotes', event.target.value)}
                  />
                </PartyField>
              </div>
            </details>
          </fieldset>

          <PartyFormActions
            saving={saving}
            disabled={
              blocked ||
              (editor === 'new' &&
                (!canCreate || !draft.legalEntityId || !draft.accountType || !draft.currencyCode))
            }
            onCancel={() => {
              if (!saving) {
                setEditor(null)
                setError(null)
              }
            }}
          />
        </form>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <select
          className={partyInputClass}
          aria-label={t('accounts.fields.accountType')}
          value={type}
          disabled={saving || editorVisible}
          onChange={(event) => {
            setType(event.target.value as PartyAccountType | 'ALL')

            setPage(1)
          }}
        >
          <option value="ALL">{t('accounts.types.ALL')}</option>

          {PARTY_ACCOUNT_TYPES.map((item) => (
            <option key={item} value={item}>
              {t(`accounts.types.${item}`)}
            </option>
          ))}
        </select>

        <select
          className={partyInputClass}
          aria-label={t('fields.status')}
          value={status}
          disabled={saving || editorVisible}
          onChange={(event) => {
            setStatus(event.target.value as PartyAccountStatus | 'ALL')

            setPage(1)
          }}
        >
          <option value="ALL">{t('accounts.statuses.ALL')}</option>

          {PARTY_ACCOUNT_STATUSES.map((item) => (
            <option key={item} value={item}>
              {t(`accounts.statuses.${item}`)}
            </option>
          ))}
        </select>
      </div>

      <div className="min-h-36 space-y-2">
        {loading ? (
          <p role="status" className="py-8 text-center text-sm text-content-secondary">
            {t('accounts.messages.loading')}
          </p>
        ) : rows.length === 0 && !current?.error ? (
          <p className="py-8 text-center text-sm text-content-secondary">
            {t('accounts.messages.empty')}
          </p>
        ) : (
          rows.map((row) => (
            <article key={row.id} className={partyRowClass}>
              <div className="flex min-w-0 flex-1 gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-app-sm bg-surface-secondary text-content-secondary">
                  <Landmark size={19} aria-hidden="true" />
                </div>

                <div className="min-w-0 space-y-1.5">
                  <h3 className="break-words text-sm font-semibold text-content">
                    {row.name || t(`accounts.types.${row.accountType}`)}
                  </h3>

                  <p className="text-xs text-content-secondary">
                    <bdi>{row.accountCode}</bdi>
                    {' · '}
                    {row.legalEntityName ?? '—'}
                    {' · '}
                    {row.currencyCode}
                  </p>

                  <p className="text-xs text-content-secondary">
                    {labels.opening}
                    {': '}

                    <bdi className="font-medium text-content">{amount(row)}</bdi>
                  </p>

                  <span
                    className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                      row.status === 'ACTIVE'
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'bg-surface-secondary text-content-secondary'
                    }`}
                  >
                    {t(`accounts.statuses.${row.status}`)}
                  </span>

                  {row.description && (
                    <p className="whitespace-pre-wrap break-words text-xs text-content-secondary">
                      {row.description}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {writable(row) && (
                  <button
                    type="button"
                    className={`${partyButtonClass} min-w-10 px-2`}
                    title={t('actions.edit')} aria-label={t('actions.edit')}
                    disabled={blocked || editorVisible}
                    onClick={() => open(row)}
                  >
                    <Pencil size={16} aria-hidden="true" />
                  </button>
                )}

                {canSuspend &&
                  !row.isSystemProtected &&
                  transitions[row.status]
                    .filter((next) => next !== 'ACTIVE' || canWrite)
                    .map((next) => (
                      <button
                        key={next}
                        type="button"
                        className={partyButtonClass}
                        disabled={blocked || editorVisible}
                        onClick={() => void changeStatus(row, next)}
                      >
                        {t(`accounts.actions.to.${next}`)}
                      </button>
                    ))}
              </div>
            </article>
          ))
        )}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
        <span className="text-xs text-content-secondary">
          {t('pagination.page', {
            page,
            total: pages
          })}
        </span>

        <div className="flex gap-2">
          <button
            type="button"
            className={partyButtonClass}
            disabled={blocked || editorVisible || page <= 1}
            onClick={() => setPage((value) => Math.max(1, value - 1))}
            aria-label={t('actions.previous')}
          >
            <Previous size={16} aria-hidden="true" />
          </button>

          <button
            type="button"
            className={partyButtonClass}
            disabled={blocked || editorVisible || page >= pages}
            onClick={() => setPage((value) => value + 1)}
            aria-label={t('actions.next')}
          >
            <Next size={16} aria-hidden="true" />
          </button>
        </div>
      </footer>

      <p className="text-xs leading-6 text-content-secondary">{t('accounts.messages.guidance')}</p>
    </section>
  )
}

export default function PartyAccountManager(props: Props): React.JSX.Element {
  const { t } = useTranslation('parties')

  if (!props.canViewSensitive) {
    return (
      <p className="rounded-app-md border border-line bg-surface p-4 text-sm text-content-secondary">
        {t('accounts.messages.restricted')}
      </p>
    )
  }

  return (
    <AccountsContent
      key={JSON.stringify([props.identityKey, props.party.tenantId, props.party.id, props.canManageSensitive, props.canViewSensitive, props.legalEntityIds])}
      {...props}
    />
  )
}
