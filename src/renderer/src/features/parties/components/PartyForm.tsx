import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  PARTY_PRIVACY_LEVELS,
  isCreatePartyRequest,
  isUpdatePartyRequest
} from '../../../../../shared/contracts/parties'
import type {
  CreatePartyRequest,
  PartyCoreFields,
  PartyPrivacyLevel,
  PartyRecord,
  PartyType,
  UpdatePartyRequest
} from '../../../../../shared/contracts/parties'

type SubmitRequest = CreatePartyRequest | UpdatePartyRequest

type TextField =
  | 'displayName' | 'legalName' | 'tradingName' | 'shortName'
  | 'firstName' | 'middleName' | 'lastName' | 'preferredName'
  | 'organizationRegistrationNumber' | 'taxIdentificationNumber'
  | 'organizationType' | 'countryCode' | 'preferredLocale'
  | 'preferredCurrencyCode' | 'description' | 'internalNotes'
  | 'externalReference'

interface FormValues extends Record<TextField, string> {
  privacyLevel: PartyPrivacyLevel
  isSensitive: boolean
}

interface PartyFormProps {
  readonly party: PartyRecord | null
  readonly canManageSensitive: boolean
  readonly canViewSensitive: boolean
  readonly saving: boolean
  readonly onSave: (request: SubmitRequest) => Promise<void>
  readonly onCancel: () => void
}

const inputClass =
  'min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-60'

const textLimits: Record<TextField, number> = {
  displayName: 160,
  legalName: 160,
  tradingName: 160,
  shortName: 100,
  firstName: 100,
  middleName: 100,
  lastName: 100,
  preferredName: 100,
  organizationRegistrationNumber: 80,
  taxIdentificationNumber: 80,
  organizationType: 80,
  countryCode: 2,
  preferredLocale: 5,
  preferredCurrencyCode: 3,
  description: 1000,
  internalNotes: 2000,
  externalReference: 120
}

function initialValues(party: PartyRecord | null): FormValues {
  return {
    displayName: party?.displayName ?? '',
    legalName: party?.legalName ?? '',
    tradingName: party?.tradingName ?? '',
    shortName: party?.shortName ?? '',
    firstName: party?.firstName ?? '',
    middleName: party?.middleName ?? '',
    lastName: party?.lastName ?? '',
    preferredName: party?.preferredName ?? '',
    organizationRegistrationNumber: party?.organizationRegistrationNumber ?? '',
    taxIdentificationNumber: party?.taxIdentificationNumber ?? '',
    organizationType: party?.organizationType ?? '',
    countryCode: party ? (party.countryCode ?? '') : 'AF',
    preferredLocale: party?.preferredLocale ?? '',
    preferredCurrencyCode: party?.preferredCurrencyCode ?? '',
    description: party?.description ?? '',
    internalNotes: party?.internalNotes ?? '',
    externalReference: party?.externalReference ?? '',
    privacyLevel: party?.privacyLevel ?? 'TENANT',
    isSensitive: party?.isSensitive ?? false
  }
}

function nullable(value: string): string | null {
  return value.normalize('NFKC').trim() || null
}

function coreValues(
  values: FormValues,
  type: PartyType,
  canEditSensitive: boolean
): PartyCoreFields {
  const common = {
    displayName: values.displayName.normalize('NFKC').trim(),
    legalName: nullable(values.legalName),
    shortName: nullable(values.shortName),
    countryCode: nullable(values.countryCode.toUpperCase()),
    preferredLocale: nullable(values.preferredLocale),
    preferredCurrencyCode: nullable(values.preferredCurrencyCode.toUpperCase()),
    description: nullable(values.description)
  }
  const identity = type === 'PERSON'
    ? {
        firstName: nullable(values.firstName),
        middleName: nullable(values.middleName),
        lastName: nullable(values.lastName),
        preferredName: nullable(values.preferredName)
      }
    : {
        tradingName: nullable(values.tradingName),
        organizationType: nullable(values.organizationType)
      }
  const privateValues = canEditSensitive
    ? {
        taxIdentificationNumber: nullable(values.taxIdentificationNumber),
        organizationRegistrationNumber: type === 'ORGANIZATION'
          ? nullable(values.organizationRegistrationNumber)
          : null,
        internalNotes: nullable(values.internalNotes),
        externalReference: nullable(values.externalReference),
        privacyLevel: values.privacyLevel,
        isSensitive: values.isSensitive
      }
    : {}
  return { ...common, ...identity, ...privateValues }
}

export default function PartyForm({
  party,
  canManageSensitive,
  canViewSensitive,
  saving,
  onSave,
  onCancel
}: PartyFormProps): React.JSX.Element {
  const { t } = useTranslation('parties')
  const [type, setType] = useState<PartyType>(party?.type ?? 'PERSON')
  const [code, setCode] = useState(party?.code ?? '')
  const [values, setValues] = useState<FormValues>(() => initialValues(party))
  const [localError, setLocalError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const canEditSensitive = canManageSensitive && canViewSensitive
  const disabled = saving || submitting

  function setField<K extends keyof FormValues>(key: K, value: FormValues[K]): void {
    setValues((current) => ({ ...current, [key]: value }))
    setLocalError(null)
  }

  const field = (key: TextField, options?: { multiline?: boolean; rows?: number }): React.JSX.Element => {
    const multiline = options?.multiline ?? false
    return (
      <label key={key} className={multiline ? 'block sm:col-span-2' : 'block'}>
        <span className="mb-2 block text-xs font-semibold text-content-secondary">
          {t(`fields.${key}`)}
        </span>
        {multiline ? (
          <textarea
            className={`${inputClass} min-h-24 py-3`}
            rows={options?.rows ?? 3}
            maxLength={textLimits[key]}
            value={values[key]}
            disabled={disabled}
            onChange={(event) => setField(key, event.target.value)}
          />
        ) : (
          <input
            className={inputClass}
            type="text"
            maxLength={textLimits[key]}
            required={key === 'displayName'}
            value={values[key]}
            disabled={disabled}
            onChange={(event) => setField(key, event.target.value)}
            dir={key === 'countryCode' || key === 'preferredCurrencyCode' || key === 'preferredLocale' ? 'ltr' : undefined}
          />
        )}
      </label>
    )
  }

  async function submit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (disabled) return
    setLocalError(null)
    const prepared = coreValues(values, type, canEditSensitive)
    let request: SubmitRequest

    if (!party) {
      request = {
        code: code.trim().toUpperCase(),
        type,
        ...prepared
      }
      if (!isCreatePartyRequest(request)) {
        setLocalError('errors.invalidFields')
        return
      }
    } else {
      const changes: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(prepared)) {
        if (value !== party[key as keyof PartyRecord]) changes[key] = value
      }
      if (Object.keys(changes).length === 0) {
        setLocalError('messages.noChanges')
        return
      }
      request = {
        partyId: party.id,
        version: party.version,
        changes: changes as Partial<PartyCoreFields>
      }
      if (!isUpdatePartyRequest(request)) {
        setLocalError('errors.invalidFields')
        return
      }
    }

    setSubmitting(true)
    try {
      await onSave(request)
    } catch {
      setLocalError(null)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-2 block text-xs font-semibold text-content-secondary">{t('fields.code')}</span>
          <input
            className={inputClass}
            required
            type="text"
            dir="ltr"
            pattern="[A-Za-z][A-Za-z0-9_-]{1,39}"
            maxLength={40}
            value={code}
            disabled={disabled || party !== null}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
          />
        </label>
        <label className="block">
          <span className="mb-2 block text-xs font-semibold text-content-secondary">{t('fields.type')}</span>
          <select
            className={inputClass}
            value={type}
            disabled={disabled || party !== null}
            onChange={(event) => setType(event.target.value as PartyType)}
          >
            <option value="PERSON">{t('types.PERSON')}</option>
            <option value="ORGANIZATION">{t('types.ORGANIZATION')}</option>
          </select>
        </label>
        {field('displayName')}
        {field('shortName')}
        {field('legalName')}
        {type === 'PERSON' ? (
          <>
            {field('firstName')}
            {field('middleName')}
            {field('lastName')}
            {field('preferredName')}
          </>
        ) : (
          <>
            {field('tradingName')}
            {field('organizationType')}
          </>
        )}
        {field('countryCode')}
        {field('preferredLocale')}
        {field('preferredCurrencyCode')}
        {field('description', { multiline: true })}
      </div>

      {canEditSensitive && (
        <fieldset className="rounded-xl border border-line p-4 sm:p-5">
          <legend className="px-2 text-sm font-semibold text-content">{t('sections.sensitive')}</legend>
          <p className="mb-4 text-xs leading-6 text-content-secondary">{t('messages.sensitiveGuidance')}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {type === 'ORGANIZATION' && field('organizationRegistrationNumber')}
            {field('taxIdentificationNumber')}
            {field('externalReference')}
            <label className="block">
              <span className="mb-2 block text-xs font-semibold text-content-secondary">{t('fields.privacyLevel')}</span>
              <select
                className={inputClass}
                disabled={disabled}
                value={values.privacyLevel}
                onChange={(event) => setField('privacyLevel', event.target.value as PartyPrivacyLevel)}
              >
                {PARTY_PRIVACY_LEVELS.map((privacy) => (
                  <option key={privacy} value={privacy}>{t(`privacy.${privacy}`)}</option>
                ))}
              </select>
            </label>
            <label className="flex min-h-11 items-center gap-3 sm:col-span-2">
              <input
                type="checkbox"
                className="size-4 accent-brand"
                checked={values.isSensitive}
                disabled={disabled}
                onChange={(event) => setField('isSensitive', event.target.checked)}
              />
              <span className="text-sm text-content">{t('fields.isSensitive')}</span>
            </label>
            {field('internalNotes', { multiline: true })}
          </div>
        </fieldset>
      )}

      {localError && <p role="alert" className="text-sm text-danger">{t(localError)}</p>}
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" onClick={onCancel} disabled={disabled}
          className="min-h-11 rounded-xl border border-line px-5 text-sm font-semibold text-content disabled:opacity-60">
          {t('actions.cancel')}
        </button>
        <button type="submit" disabled={disabled}
          className="min-h-11 rounded-xl bg-brand px-5 text-sm font-semibold text-white disabled:opacity-60">
          {disabled ? t('actions.saving') : t('actions.save')}
        </button>
      </div>
    </form>
  )
}
