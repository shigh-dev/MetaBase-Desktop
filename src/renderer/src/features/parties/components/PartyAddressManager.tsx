// src/renderer/src/features/parties/components/PartyAddressManager.tsx

import { useState } from 'react'
import type { FormEvent } from 'react'

import { MapPin, Pencil } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  PARTY_ADDRESS_METHODS,
  PARTY_ADDRESS_TYPES,
  PARTY_ADDRESS_STATUSES,
  isCreatePartyAddressRequest,
  isUpdatePartyAddressRequest
} from '../../../../../shared/contracts/party-addresses'

import type {
  PartyAddressType,
  PartyAddressStatus,
  PartyAddressFields,
  PartyAddressRecord
} from '../../../../../shared/contracts/party-addresses'

import { normalizePartyContactValue } from '../../../../../shared/contracts/party-contacts'

import { PARTY_PRIVACY_LEVELS } from '../../../../../shared/contracts/parties'
import type { PartyPrivacyLevel } from '../../../../../shared/contracts/parties'

import {
  PartySectionPanel,
  PartyField,
  PartyRowStatus,
  PartyFormActions,
  partyInputClass,
  partyButtonClass,
  partyFormClass,
  partyRowClass,
  canWritePartySection,
  optionalPartyText,
  partyChanges,
  usePartySection
} from './PartySectionPanel'

import type { PartySectionProps } from './PartySectionPanel'

interface Draft {
  addressType: PartyAddressType
  addressLine1: string
  countryCode: string
  province: string
  city: string
  district: string
  landmark: string
  contactPhone: string
  label: string
  deliveryInstructions: string
  internalNotes: string
  isPrimary: boolean
  isDefaultBilling: boolean
  isDefaultShipping: boolean
  privacyLevel: PartyPrivacyLevel
}

type Editor = 'new' | PartyAddressRecord | null

type TextKey =
  | 'addressLine1'
  | 'countryCode'
  | 'province'
  | 'city'
  | 'district'
  | 'landmark'
  | 'contactPhone'
  | 'label'
  | 'deliveryInstructions'
  | 'internalNotes'

const limits: Record<TextKey, number> = {
  addressLine1: 300,
  countryCode: 2,
  province: 100,
  city: 100,
  district: 100,
  landmark: 200,
  contactPhone: 32,
  label: 100,
  deliveryInstructions: 1000,
  internalNotes: 2000
}

const transitions: Record<PartyAddressStatus, readonly PartyAddressStatus[]> = {
  ACTIVE: ['INACTIVE', 'ARCHIVED'],
  INACTIVE: ['ACTIVE', 'ARCHIVED'],
  ARCHIVED: []
}

const statusActions = {
  ACTIVE: 'activate',
  INACTIVE: 'deactivate',
  ARCHIVED: 'archive'
} as const

function draftOf(row: PartyAddressRecord | null, country: string): Draft {
  return {
    addressType: row?.addressType ?? 'OTHER',
    addressLine1: row?.addressLine1 ?? '',
    countryCode: row?.countryCode ?? country,
    province: row?.province ?? '',
    city: row?.city ?? '',
    district: row?.district ?? '',
    landmark: row?.landmark ?? '',
    contactPhone: row?.contactPhone ?? '',
    label: row?.label ?? '',
    deliveryInstructions: row?.deliveryInstructions ?? '',
    internalNotes: row?.internalNotes ?? '',
    isPrimary: row?.isPrimary ?? false,
    isDefaultBilling: row?.isDefaultBilling ?? false,
    isDefaultShipping: row?.isDefaultShipping ?? false,
    privacyLevel: row?.privacyLevel ?? 'TENANT'
  }
}

function valuesOf(draft: Draft, allowNotes: boolean): PartyAddressFields {
  return {
    addressType: draft.addressType,
    addressLine1: draft.addressLine1.trim(),
    countryCode: draft.countryCode.trim().toUpperCase(),
    province: optionalPartyText(draft.province),
    city: optionalPartyText(draft.city),
    district: optionalPartyText(draft.district),
    landmark: optionalPartyText(draft.landmark),
    contactPhone: optionalPartyText(draft.contactPhone),
    label: optionalPartyText(draft.label),
    deliveryInstructions: optionalPartyText(draft.deliveryInstructions),

    ...(allowNotes ? { internalNotes: optionalPartyText(draft.internalNotes) } : {}),

    isPrimary: draft.isPrimary,
    isDefaultBilling: draft.isDefaultBilling,
    isDefaultShipping: draft.isDefaultShipping,
    privacyLevel: draft.privacyLevel
  }
}

export default function PartyAddressManager(props: PartySectionProps): React.JSX.Element {
  const { party, canViewSensitive, canManageSensitive } = props
  const { t, i18n } = useTranslation('parties')

  const state = usePartySection<PartyAddressRecord>(props, PARTY_ADDRESS_METHODS.LIST)

  const canWrite = canWritePartySection(props)
  const allowPrivate = canViewSensitive && canManageSensitive

  const country =
    party.countryCode && /^[A-Z]{2}$/.test(party.countryCode) ? party.countryCode : 'AF'

  const [editor, setEditor] = useState<Editor>(null)
  const [draft, setDraft] = useState<Draft>(() => draftOf(null, country))

  const language = i18n.language.startsWith('en')
    ? 'en'
    : i18n.language.startsWith('ps')
      ? 'ps'
      : 'fa'

  const addressExample = {
    fa: 'مثلاً ناحیه اول، بازار مرکزی، نزدیک مسجد',
    ps: 'لکه لومړۍ ناحیه، مرکزي بازار، جومات ته نږدې',
    en: 'e.g. District 1, central market, near the mosque'
  }[language]

  const advancedLabel = {
    fa: 'اطلاعات تکمیلی (اختیاری)',
    ps: 'اضافي معلومات (اختیاري)',
    en: 'Additional information (optional)'
  }[language]

  function editable(row: PartyAddressRecord): boolean {
    return canWrite && row.status !== 'ARCHIVED' && (row.privacyLevel === 'TENANT' || allowPrivate)
  }

  function open(row: PartyAddressRecord | null): void {
    if (!canWrite || state.blocked || (row && !editable(row))) {
      return
    }

    setEditor(row ?? 'new')
    setDraft(draftOf(row, country))
    state.resetFeedback()
  }

  function close(): void {
    if (state.saving) return

    setEditor(null)
    state.resetFeedback()
  }

  function change<K extends keyof Draft>(key: K, value: Draft[K]): void {
    setDraft((previous) => ({ ...previous, [key]: value }))
    state.resetFeedback()
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (!editor || !canWrite || state.blocked) return

    if (editor !== 'new' && !editable(editor)) return

    if (draft.privacyLevel !== 'TENANT' && !allowPrivate) {
      state.setMutationError('errors.ACCESS_DENIED')
      return
    }

    let values = valuesOf(draft, allowPrivate)

    const changedPhone =
      editor === 'new' || values.contactPhone !== optionalPartyText(editor.contactPhone ?? '')

    if (changedPhone && values.contactPhone) {
      const normalized = normalizePartyContactValue('PHONE', values.contactPhone)

      if (normalized === null) {
        state.setMutationError('errors.INVALID_PAYLOAD')
        return
      }

      values = {
        ...values,
        contactPhone: normalized
      }
    }

    if (editor === 'new') {
      const request = {
        partyId: party.id,
        ...values
      }

      if (!isCreatePartyAddressRequest(request)) {
        state.setMutationError('errors.INVALID_PAYLOAD')
        return
      }

      const saved = await state.execute(
        () => window.api.rpc.invoke<PartyAddressRecord>(PARTY_ADDRESS_METHODS.CREATE, request),
        'addresses.messages.created'
      )

      if (saved) setEditor(null)
    } else {
      const changes = partyChanges(valuesOf(draftOf(editor, country), allowPrivate), values)

      if (Object.keys(changes).length === 0) {
        state.setNotice('addresses.messages.noChanges')
        return
      }

      const request = {
        partyId: party.id,
        addressId: editor.id,
        version: editor.version,
        changes
      }

      if (!isUpdatePartyAddressRequest(request)) {
        state.setMutationError('errors.INVALID_PAYLOAD')
        return
      }

      const saved = await state.execute(
        () => window.api.rpc.invoke<PartyAddressRecord>(PARTY_ADDRESS_METHODS.UPDATE, request),
        'addresses.messages.updated'
      )

      if (saved) setEditor(null)
    }
  }

  async function changeStatus(row: PartyAddressRecord, next: PartyAddressStatus): Promise<void> {
    if (!editable(row) || state.blocked || !transitions[row.status].includes(next)) return

    if (
      !window.confirm(
        t('addresses.messages.confirmStatus', {
          status: t(`addresses.statuses.${next}`)
        })
      )
    )
      return

    const saved = await state.execute(
      () =>
        window.api.rpc.invoke<PartyAddressRecord>(PARTY_ADDRESS_METHODS.STATUS, {
          partyId: party.id,
          addressId: row.id,
          version: row.version,
          status: next
        }),
      'addresses.messages.statusChanged'
    )

    if (saved) setEditor(null)
  }

  function field(key: TextKey, multiline = false): React.JSX.Element {
    const placeholder =
      key === 'addressLine1'
        ? addressExample
        : key === 'countryCode'
          ? 'AF'
          : key === 'contactPhone'
            ? '07X XXX XXXX'
            : t(`addresses.fields.${key}`)

    const required = key === 'addressLine1' || key === 'countryCode'

    return (
      <PartyField label={`${t(`addresses.fields.${key}`)}${required ? ' *' : ''}`}>
        {multiline ? (
          <textarea
            rows={3}
            maxLength={limits[key]}
            value={draft[key]}
            placeholder={placeholder}
            className={`${partyInputClass} py-2.5`}
            onChange={(event) => change(key, event.target.value)}
          />
        ) : (
          <input
            type="text"
            inputMode={key === 'contactPhone' ? 'tel' : 'text'}
            dir={key === 'countryCode' || key === 'contactPhone' ? 'ltr' : undefined}
            required={required}
            maxLength={limits[key]}
            value={draft[key]}
            placeholder={placeholder}
            className={partyInputClass}
            onChange={(event) =>
              change(
                key,
                key === 'countryCode' ? event.target.value.toUpperCase() : event.target.value
              )
            }
          />
        )}
      </PartyField>
    )
  }

  const editorVisible = editor !== null && canWrite && (editor === 'new' || editable(editor))

  const optionFlags = ['isDefaultBilling', 'isDefaultShipping'] as const

  return (
    <PartySectionPanel
      {...state}
      name="addresses"
      statuses={PARTY_ADDRESS_STATUSES}
      onStatusChange={state.changeFilter}
      onRefresh={state.refresh}
      onPageChange={state.changePage}
      addLabel="addresses.actions.new"
      onAdd={canWrite && !editorVisible ? () => open(null) : undefined}
      empty={state.items.length === 0}
      editor={
        editorVisible && (
          <form onSubmit={(event) => void save(event)} className={partyFormClass}>
            <h3 className="text-sm font-semibold text-content">
              {t(editor === 'new' ? 'addresses.actions.new' : 'addresses.actions.edit')}
            </h3>

            <fieldset disabled={state.saving} className="space-y-3 disabled:opacity-60">
              <div className="grid gap-3 sm:grid-cols-2">
                <PartyField label={t('addresses.fields.addressType')}>
                  <select
                    className={partyInputClass}
                    value={draft.addressType}
                    onChange={(event) =>
                      change('addressType', event.target.value as PartyAddressType)
                    }
                  >
                    {PARTY_ADDRESS_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {t(`addresses.types.${type}`)}
                      </option>
                    ))}
                  </select>
                </PartyField>

                {field('countryCode')}
                {field('province')}
                {field('city')}
                {field('district')}
                {field('landmark')}
              </div>

              {field('addressLine1')}

              <label className="flex items-center gap-3 text-sm text-content">
                <input
                  type="checkbox"
                  className="size-4 accent-brand"
                  checked={draft.isPrimary}
                  onChange={(event) => change('isPrimary', event.target.checked)}
                />

                {t('addresses.fields.isPrimary')}
              </label>

              <details className="rounded-app-sm border border-line p-3">
                <summary className="cursor-pointer text-sm font-semibold text-content">
                  {advancedLabel}
                </summary>

                <div className="mt-3 space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    {field('label')}
                    {field('contactPhone')}
                  </div>

                  {field('deliveryInstructions', true)}

                  <div className="grid gap-3 sm:grid-cols-2">
                    {optionFlags.map((flag) => (
                      <label key={flag} className="flex items-center gap-2 text-sm text-content">
                        <input
                          type="checkbox"
                          checked={draft[flag]}
                          onChange={(event) => change(flag, event.target.checked)}
                          className="size-4 accent-brand"
                        />

                        {t(`addresses.fields.${flag}`)}
                      </label>
                    ))}
                  </div>

                  {allowPrivate && (
                    <>
                      <PartyField label={t('addresses.fields.privacyLevel')}>
                        <select
                          className={partyInputClass}
                          value={draft.privacyLevel}
                          onChange={(event) =>
                            change('privacyLevel', event.target.value as PartyPrivacyLevel)
                          }
                        >
                          {PARTY_PRIVACY_LEVELS.map((level) => (
                            <option key={level} value={level}>
                              {t(`privacy.${level}`)}
                            </option>
                          ))}
                        </select>
                      </PartyField>

                      {field('internalNotes', true)}
                    </>
                  )}
                </div>
              </details>
            </fieldset>

            <PartyFormActions
              saving={state.saving}
              disabled={
                state.blocked ||
                !draft.addressLine1.trim() ||
                !/^[A-Z]{2}$/.test(draft.countryCode.trim())
              }
              onCancel={close}
            />
          </form>
        )
      }
    >
      {state.items.map((row) => {
        const location = [row.province, row.city, row.district, row.countryCode]
          .filter(Boolean)
          .join(' · ')

        return (
          <article key={row.id} className={partyRowClass + " !gap-2 !p-2 items-center"}>
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-app-sm bg-surface-secondary text-content-secondary">
                <MapPin size={19} aria-hidden="true" />
              </div>

              <div className="min-w-0 space-y-1.5">
                <p className="text-xs text-content-secondary">
                  {row.label || t(`addresses.types.${row.addressType}`)}
                </p>

                <p className="break-words text-sm font-semibold text-content">{row.addressLine1}</p>

                {row.addressLine2 && (
                  <p className="break-words text-xs text-content-secondary">{row.addressLine2}</p>
                )}

                <p className="break-words text-xs text-content-secondary">{location}</p>

                {row.landmark && (
                  <p className="break-words text-xs text-content-secondary">{row.landmark}</p>
                )}

                {row.contactPhone && (
                  <p className="text-xs text-content-secondary">
                    <bdi>{row.contactPhone}</bdi>
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <PartyRowStatus name="addresses" status={row.status} />

                  {row.isPrimary && (
                    <span className="text-xs text-brand">{t('addresses.fields.isPrimary')}</span>
                  )}

                  {row.isVerified && (
                    <span className="text-xs text-content-secondary">
                      {t('addresses.messages.verified')}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {editable(row) && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={state.blocked || editorVisible}
                  className={`${partyButtonClass} min-w-10 px-2`}
                  onClick={() => open(row)}
                  title={t('actions.edit')}
                  aria-label={t('actions.edit')}
                >
                  <Pencil size={14} aria-hidden="true" />
                </button>

                {transitions[row.status].length > 0 && (
                  <details className="rounded-app-sm border border-line">
                    <summary className="flex min-h-8 cursor-pointer items-center gap-2 px-2 text-xs font-medium text-content-secondary hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand">{t('actions.changeStatus')}</summary>
                    <div className="flex flex-wrap gap-1.5 border-t border-line p-2">
                      {transitions[row.status].map((next) => (
                  <button
                    key={next}
                    type="button"
                    disabled={state.blocked || editorVisible}
                    className={partyButtonClass}
                    onClick={() => void changeStatus(row, next)}
                  >
                    {t(`addresses.actions.${statusActions[next]}`)}
                  </button>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            )}
          </article>
        )
      })}
    </PartySectionPanel>
  )
}
