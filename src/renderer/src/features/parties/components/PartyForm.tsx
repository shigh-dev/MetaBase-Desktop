// src/renderer/src/features/parties/components/PartyForm.tsx

import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'

import { Building2, Lock, RefreshCw, Save, UserRound, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  PARTY_TEXT_LIMITS,
  isCreatePartyRequest,
  isUpdatePartyRequest,
  normalizePartyRegistrationPhone
} from '../../../../../shared/contracts/parties'

import type {
  CreatePartyRequest,
  PartyCoreFields,
  PartyRecord,
  PartyType,
  UpdatePartyRequest
} from '../../../../../shared/contracts/parties'

import { PARTY_ROLE_TYPES } from '../../../../../shared/contracts/party-roles'
import type { PartyRoleType } from '../../../../../shared/contracts/party-roles'

import { partiesApi, partiesErrorKey } from '../hooks/useParties'

type SubmitRequest = CreatePartyRequest | UpdatePartyRequest

interface PartyFormProps {
  readonly party: PartyRecord | null
  readonly customerOnly?: boolean
  readonly initialName?: string
  readonly submitDisabled?: boolean
  readonly canManageSensitive: boolean
  readonly canViewSensitive: boolean
  readonly saving: boolean
  readonly onSave: (request: SubmitRequest) => Promise<void>
  readonly onCancel: () => void
}

const inputClass =
  'min-h-11 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-60'

const labelClass =
  'mb-2 block text-xs font-semibold text-content-secondary'

function normalizeName(value: string): string {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim()
}

function normalizeDescription(value: string): string | null {
  return value.normalize('NFKC').trim() || null
}

export default function PartyForm({
  party,
  customerOnly = false,
  initialName = '',
  submitDisabled = false,
  saving,
  onSave,
  onCancel
}: PartyFormProps): React.JSX.Element {
  const { t, i18n } = useTranslation('parties')

  const [type, setType] = useState<PartyType>(party?.type ?? 'PERSON')
  const [displayName, setDisplayName] = useState(party?.displayName ?? initialName)
  const [description, setDescription] = useState(party?.description ?? '')
  const [roles, setRoles] = useState<readonly PartyRoleType[]>(['CUSTOMER'])
  const [phone, setPhone] = useState('')
  const [preview, setPreview] = useState<string | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [previewRevision, setPreviewRevision] = useState(0)
  const [localError, setLocalError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const submitLock = useRef(false)
  const nameDirty = useRef(false)
  const descriptionDirty = useRef(false)
  const disabled = saving || submitting

  const language = i18n.language.startsWith('en')
    ? 'en'
    : i18n.language.startsWith('ps') ? 'ps' : 'fa'

  const optional = { fa: 'اختیاری', ps: 'اختیاري', en: 'Optional' }[language]

  const namePlaceholder = type === 'PERSON'
    ? { fa: 'مثلاً احمد محمدی', ps: 'لکه احمد محمدي', en: 'e.g. Ahmad Mohammadi' }[language]
    : { fa: 'مثلاً شرکت تجارتی افغان', ps: 'لکه افغان سوداګریز شرکت', en: 'e.g. Afghan Trading Company' }[language]

  useEffect(() => {
    if (party !== null) return

    let cancelled = false
    setPreview(null)
    setPreviewError(null)

    void partiesApi.nextCode()
      .then((code) => {
        if (!/^PTY-[0-9]{6,36}$/.test(code)) {
          throw new Error('INVALID_REQUEST')
        }
        if (!cancelled) setPreview(code)
      })
      .catch((error: unknown) => {
        if (!cancelled) setPreviewError(partiesErrorKey(error))
      })

    return () => {
      cancelled = true
    }
  }, [party, previewRevision])

  function toggleRole(role: PartyRoleType): void {
    setRoles((current) => current.includes(role)
      ? current.filter((item) => item !== role)
      : [...current, role])
    setLocalError(null)
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (disabled || submitDisabled || submitLock.current) return

    setLocalError(null)
    const name = normalizeName(displayName)
    const notes = normalizeDescription(description)

    if (!name) {
      setLocalError('errors.invalidFields')
      return
    }

    let request: SubmitRequest

    if (party === null) {
      const normalizedPhone = phone.trim()
        ? normalizePartyRegistrationPhone(phone)
        : null

      if (roles.length === 0 || (phone.trim() && normalizedPhone === null)) {
        setLocalError('errors.invalidFields')
        return
      }

      const proposed = {
        type,
        displayName: name,
        roleTypes: customerOnly ? ['CUSTOMER'] as const : roles,
        ...(normalizedPhone !== null ? { phone: normalizedPhone } : {}),
        ...(notes !== null ? { description: notes } : {})
      }

      if (!isCreatePartyRequest(proposed)) {
        setLocalError('errors.invalidFields')
        return
      }
      request = proposed
    } else {
      const changes: Partial<PartyCoreFields> = {
        ...(nameDirty.current && name !== party.displayName
          ? { displayName: name }
          : {}),
        ...(descriptionDirty.current && notes !== party.description
          ? { description: notes }
          : {})
      }

      if (Object.keys(changes).length === 0) {
        setLocalError('messages.noChanges')
        return
      }

      const proposed = {
        partyId: party.id,
        version: party.version,
        changes
      }

      if (!isUpdatePartyRequest(proposed)) {
        setLocalError('errors.invalidFields')
        return
      }
      request = proposed
    }

    submitLock.current = true
    setSubmitting(true)
    try {
      await onSave(request)
    } catch {
      return
    } finally {
      submitLock.current = false
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-5" aria-busy={disabled}>
      <fieldset disabled={disabled} className="space-y-5 disabled:opacity-70">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block min-w-0">
            <span className={labelClass}>{t('fields.code')}</span>
            <div className="relative">
              <input
                type="text"
                dir="ltr"
                readOnly
                value={party?.code ?? preview ?? ''}
                placeholder="PTY-000000"
                className={`${inputClass} pe-10`}
              />
              <Lock size={16} className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-content-muted" aria-hidden="true" />
            </div>
          </label>

          <div className="min-w-0">
            <span className={labelClass}>{t('fields.type')}</span>
            {party ? (
              <div className="flex min-h-11 items-center rounded-xl border border-line bg-surface-secondary px-3 text-sm text-content">
                {t(`types.${party.type}`)}
              </div>
            ) : (
              <div role="group" aria-label={t('fields.type')} className="grid grid-cols-2 gap-2">
                {([
                  { id: 'PERSON', icon: UserRound },
                  { id: 'ORGANIZATION', icon: Building2 }
                ] as const).map(({ id, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={type === id}
                    onClick={() => { setType(id); setLocalError(null) }}
                    className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border px-2 py-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-brand ${type === id ? 'border-brand bg-brand-soft text-brand' : 'border-line text-content-secondary hover:bg-surface-secondary'}`}
                  >
                    <Icon size={17} aria-hidden="true" />
                    {t(`types.${id}`)}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {previewError && !party && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-xs text-danger">
            <span>{t(previewError)}{customerOnly && <span dir="ltr"> · {previewError.replace(/^errors\./, '')}</span>}</span>
            <button type="button" onClick={() => setPreviewRevision((value) => value + 1)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line px-3 py-2 hover:bg-surface-secondary">
              <RefreshCw size={14} aria-hidden="true" />
              {t('actions.refresh')}
            </button>
          </div>
        )}

        <label className="block">
          <span className={labelClass}>
            {t('fields.displayName')} <span className="text-danger">*</span>
          </span>
          <input
            type="text"
            required
            maxLength={PARTY_TEXT_LIMITS.displayName}
            value={displayName}
            placeholder={namePlaceholder}
            className={inputClass}
            onChange={(event) => {
              nameDirty.current = true
              setDisplayName(event.target.value)
              setLocalError(null)
            }}
          />
        </label>

        {!party ? (
          <>
            <fieldset>
              <legend className={labelClass}>
                {t('roles.fields.roleType')} <span className="text-danger">*</span>
              </legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {(customerOnly ? PARTY_ROLE_TYPES.filter((role) => role === 'CUSTOMER') : PARTY_ROLE_TYPES).map((role) => {
                  const checked = roles.includes(role)
                  return (
                    <label key={role} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-4 text-sm font-medium ${checked ? 'border-brand bg-brand-soft text-brand' : 'border-line text-content hover:bg-surface-secondary'}`}>
                      <input type="checkbox" checked={checked} disabled={customerOnly} onChange={() => toggleRole(role)} className="size-4 accent-current" />
                      {t(`roles.types.${role}`)}
                    </label>
                  )
                })}
              </div>
            </fieldset>

            <label className="block">
              <span className={labelClass}>{t('contacts.types.MOBILE')} ({optional})</span>
              <input
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                dir="ltr"
                maxLength={40}
                value={phone}
                placeholder="07X XXX XXXX"
                className={inputClass}
                onChange={(event) => { setPhone(event.target.value); setLocalError(null) }}
              />
            </label>
          </>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-line p-3">
              <span className={labelClass}>{t('roles.fields.roleType')}</span>
              <div className="flex flex-wrap gap-2">
                {(party.activeRoles ?? []).map((role) => (
                  <span key={role} className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand">
                    {t(`roles.types.${role}`)}
                  </span>
                ))}
                {(party.activeRoles?.length ?? 0) === 0 && <span className="text-sm text-content-secondary">—</span>}
              </div>
            </div>
            <div className="rounded-xl border border-line p-3">
              <span className={labelClass}>{t('contacts.types.MOBILE')}</span>
              <bdi className="text-sm text-content">{party.primaryPhone ?? '—'}</bdi>
            </div>
          </div>
        )}

        <label className="block">
          <span className={labelClass}>{t('fields.description')} ({optional})</span>
          <textarea
            rows={3}
            maxLength={PARTY_TEXT_LIMITS.description}
            value={description}
            placeholder={t('fields.description')}
            className={`${inputClass} py-3`}
            onChange={(event) => {
              descriptionDirty.current = true
              setDescription(event.target.value)
              setLocalError(null)
            }}
          />
        </label>
      </fieldset>

      {localError && (
        <p role="alert" className="rounded-xl border border-line px-4 py-3 text-sm text-danger">{t(localError)}</p>
      )}

      <div className="flex flex-wrap gap-3 border-t border-line pt-4">
        <button type="submit" disabled={disabled || submitDisabled || (!party && roles.length === 0)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50">
          <Save size={17} aria-hidden="true" />
          {t(disabled ? 'actions.saving' : 'actions.save')}
        </button>
        <button type="button" disabled={disabled} onClick={onCancel} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line px-5 text-sm font-medium text-content hover:bg-surface-secondary disabled:opacity-50">
          <X size={17} aria-hidden="true" />
          {t('actions.cancel')}
        </button>
      </div>
    </form>
  )
}