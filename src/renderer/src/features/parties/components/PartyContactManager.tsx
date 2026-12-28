// src/renderer/src/features/parties/components/PartyContactManager.tsx

import { useState } from 'react'
import type { FormEvent } from 'react'

import {
  Mail,
  Phone,
  MessageCircle,
  Globe,
  Pencil
} from 'lucide-react'

import { useTranslation } from 'react-i18next'

import {
  PARTY_CONTACT_METHODS,
  PARTY_CONTACT_TYPES,
  PARTY_CONTACT_STATUSES,
  isTelephoneContact,
  normalizePartyContactValue,
  isCreatePartyContactRequest,
  isUpdatePartyContactRequest
} from '../../../../../shared/contracts/party-contacts'

import type {
  PartyContactType,
  PartyContactStatus,
  PartyContactRecord,
  PartyContactFields
} from '../../../../../shared/contracts/party-contacts'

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
  contactType: PartyContactType
  value: string
  label: string
  isPrimary: boolean
  isPreferred: boolean
  privacyLevel: PartyPrivacyLevel
}

type Editor = 'new' | PartyContactRecord | null

const types: readonly PartyContactType[] = [
  'MOBILE',
  'PHONE',
  'WHATSAPP',
  'EMAIL',
  'TELEGRAM',
  'WEBSITE',
  'OTHER',
  'FAX'
]

const transitions: Record<
  PartyContactStatus,
  readonly PartyContactStatus[]
> = {
  ACTIVE: ['INACTIVE', 'ARCHIVED'],
  INACTIVE: ['ACTIVE', 'ARCHIVED'],
  ARCHIVED: []
}

const statusActions = {
  ACTIVE: 'activate',
  INACTIVE: 'deactivate',
  ARCHIVED: 'archive'
} as const

function draftOf(contact: PartyContactRecord | null): Draft {
  return {
    contactType: contact?.contactType ?? 'MOBILE',
    value: contact?.value ?? '',
    label: contact?.label ?? '',
    isPrimary: contact?.isPrimary ?? false,
    isPreferred: contact?.isPreferred ?? false,
    privacyLevel: contact?.privacyLevel ?? 'TENANT'
  }
}

function valuesOf(draft: Draft): PartyContactFields {
  return {
    contactType: draft.contactType,
    value: draft.value.trim(),
    label: optionalPartyText(draft.label),
    isPrimary: draft.isPrimary,
    isPreferred: draft.isPreferred,
    privacyLevel: draft.privacyLevel
  }
}

function contactIcon(type: PartyContactType) {
  if (type === 'EMAIL') return Mail
  if (type === 'WEBSITE') return Globe

  if (type === 'WHATSAPP' || type === 'TELEGRAM') {
    return MessageCircle
  }

  return Phone
}

export default function PartyContactManager(
  props: PartySectionProps
): React.JSX.Element {
  const { party, canViewSensitive, canManageSensitive } = props
  const { t } = useTranslation('parties')

  const state = usePartySection<PartyContactRecord>(
    props,
    PARTY_CONTACT_METHODS.LIST
  )

  const canWrite = canWritePartySection(props)
  const allowPrivate = canViewSensitive && canManageSensitive

  const [editor, setEditor] = useState<Editor>(null)
  const [draft, setDraft] = useState<Draft>(() => draftOf(null))

  function editable(row: PartyContactRecord): boolean {
    return canWrite &&
      row.status !== 'ARCHIVED' &&
      (row.privacyLevel === 'TENANT' || allowPrivate)
  }

  function open(row: PartyContactRecord | null): void {
    if (
      !canWrite ||
      state.blocked ||
      (row && !editable(row))
    ) return

    setEditor(row ?? 'new')
    setDraft(draftOf(row))
    state.resetFeedback()
  }

  function close(): void {
    if (state.saving) return

    setEditor(null)
    state.resetFeedback()
  }

  function change<K extends keyof Draft>(
    key: K,
    value: Draft[K]
  ): void {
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

    const normalized = normalizePartyContactValue(
      draft.contactType,
      draft.value
    )

    if (normalized === null) {
      state.setMutationError('errors.INVALID_PAYLOAD')
      return
    }

    const values: PartyContactFields = {
      ...valuesOf(draft),
      value: isTelephoneContact(draft.contactType)
        ? normalized
        : draft.value.trim()
    }

    if (editor === 'new') {
      const request = {
        partyId: party.id,
        ...values
      }

      if (!isCreatePartyContactRequest(request)) {
        state.setMutationError('errors.INVALID_PAYLOAD')
        return
      }

      const saved = await state.execute(
        () => window.api.rpc.invoke<PartyContactRecord>(
          PARTY_CONTACT_METHODS.CREATE,
          request
        ),
        'contacts.messages.created'
      )

      if (saved) setEditor(null)
    } else {
      const before = valuesOf(draftOf(editor))
      const changes = partyChanges(before, values)

      if (Object.keys(changes).length === 0) {
        state.setNotice('contacts.messages.noChanges')
        return
      }

      const request = {
        partyId: party.id,
        contactId: editor.id,
        version: editor.version,
        changes
      }

      if (!isUpdatePartyContactRequest(request)) {
        state.setMutationError('errors.INVALID_PAYLOAD')
        return
      }

      const saved = await state.execute(
        () => window.api.rpc.invoke<PartyContactRecord>(
          PARTY_CONTACT_METHODS.UPDATE,
          request
        ),
        'contacts.messages.updated'
      )

      if (saved) setEditor(null)
    }
  }

  async function changeStatus(
    row: PartyContactRecord,
    next: PartyContactStatus
  ): Promise<void> {
    if (
      !editable(row) ||
      state.blocked ||
      !transitions[row.status].includes(next)
    ) return

    if (!window.confirm(t('contacts.messages.confirmStatus', {
      status: t(`contacts.statuses.${next}`)
    }))) return

    const saved = await state.execute(
      () => window.api.rpc.invoke<PartyContactRecord>(
        PARTY_CONTACT_METHODS.STATUS,
        {
          partyId: party.id,
          contactId: row.id,
          version: row.version,
          status: next
        }
      ),
      'contacts.messages.statusChanged'
    )

    if (saved) setEditor(null)
  }

  const placeholder = isTelephoneContact(draft.contactType)
    ? '07X XXX XXXX'
    : draft.contactType === 'EMAIL'
      ? 'example@email.com'
      : draft.contactType === 'WEBSITE'
        ? 'https://metabase.af'
        : draft.contactType === 'TELEGRAM'
          ? '@username'
          : t('contacts.fields.value')

  const editorVisible = editor !== null &&
    canWrite &&
    (editor === 'new' || editable(editor))

  return (
    <PartySectionPanel
      {...state}
      name="contacts"
      statuses={PARTY_CONTACT_STATUSES}
      onStatusChange={state.changeFilter}
      onRefresh={state.refresh}
      onPageChange={state.changePage}
      addLabel="contacts.actions.new"
      onAdd={canWrite && !editorVisible ? () => open(null) : undefined}
      empty={state.items.length === 0}
      editor={editorVisible && (
        <form
          onSubmit={(event) => void save(event)}
          className={partyFormClass}
        >
          <h3 className="text-sm font-semibold text-content">
            {t(editor === 'new' ? 'contacts.actions.new' : 'contacts.actions.edit')}
          </h3>

          <fieldset
            disabled={state.saving}
            className="space-y-3 disabled:opacity-60"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <PartyField label={t('contacts.fields.contactType')}>
                <select
                  value={draft.contactType}
                  className={partyInputClass}
                  onChange={(event) =>
                    change('contactType', event.target.value as PartyContactType)
                  }
                >
                  {types.filter((type) => PARTY_CONTACT_TYPES.includes(type))
                    .map((type) => (
                      <option key={type} value={type}>
                        {t(`contacts.types.${type}`)}
                      </option>
                    ))}
                </select>
              </PartyField>

              <PartyField label={`${t('contacts.fields.value')} *`}>
                <input
                  type="text"
                  inputMode={isTelephoneContact(draft.contactType)
                    ? 'tel'
                    : draft.contactType === 'EMAIL' ? 'email' : 'text'}
                  dir={draft.contactType === 'OTHER' ? 'auto' : 'ltr'}
                  required
                  maxLength={500}
                  value={draft.value}
                  placeholder={placeholder}
                  className={partyInputClass}
                  onChange={(event) => change('value', event.target.value)}
                />
              </PartyField>
            </div>

            <PartyField label={t('contacts.fields.label')}>
              <input
                value={draft.label}
                maxLength={100}
                placeholder={t('contacts.fields.label')}
                className={partyInputClass}
                onChange={(event) => change('label', event.target.value)}
              />
            </PartyField>

            <label className="flex cursor-pointer items-center gap-3 text-sm text-content">
              <input
                type="checkbox"
                className="size-4 accent-current"
                checked={draft.isPrimary}
                onChange={(event) => change('isPrimary', event.target.checked)}
              />

              {t('contacts.fields.isPrimary')}
            </label>

            <details className="rounded-app-sm border border-line bg-surface p-3">
              <summary className="cursor-pointer text-xs font-semibold text-content">
                {t('fields.privacyLevel')} / {t('contacts.fields.isPreferred')}
              </summary>

              <div className="mt-3 space-y-3">
                <label className="flex items-center gap-3 text-sm text-content">
                  <input
                    type="checkbox"
                    className="size-4 accent-brand"
                    checked={draft.isPreferred}
                    onChange={(event) =>
                      change('isPreferred', event.target.checked)
                    }
                  />

                  {t('contacts.fields.isPreferred')}
                </label>

                {allowPrivate && (
                  <PartyField label={t('contacts.fields.privacyLevel')}>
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
                )}
              </div>
            </details>
          </fieldset>

          <PartyFormActions
            saving={state.saving}
            disabled={state.blocked || !draft.value.trim()}
            onCancel={close}
          />
        </form>
      )}
    >
      {state.items.map((row) => {
        const Icon = contactIcon(row.contactType)

        return (
          <article key={row.id} className={partyRowClass + " !gap-2 !p-2 items-center"}>
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-app-sm bg-surface-secondary text-content-secondary">
                <Icon size={19} aria-hidden="true" />
              </div>

              <div className="min-w-0">
                <p className="text-xs text-content-secondary">
                  {t(`contacts.types.${row.contactType}`)}
                </p>

                <p className="mt-1 break-all text-base font-semibold text-content">
                  <bdi>{row.value}</bdi>
                </p>

                {row.label && (
                  <p className="mt-1 break-words text-xs text-content-secondary">
                    {row.label}
                  </p>
                )}

                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <PartyRowStatus name="contacts" status={row.status} />

                  {row.isPrimary && (
                    <span className="text-xs text-brand">
                      {t('contacts.fields.isPrimary')}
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
                  title={t('contacts.actions.edit')}
                  aria-label={t('contacts.actions.edit')}
                  onClick={() => open(row)}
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
                    {t(`contacts.actions.${statusActions[next]}`)}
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
