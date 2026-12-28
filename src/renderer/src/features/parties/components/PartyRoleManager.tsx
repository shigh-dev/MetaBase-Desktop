// src/renderer/src/features/parties/components/PartyRoleManager.tsx

import { useState } from 'react'
import type { FormEvent } from 'react'

import {
  ShoppingBag,
  Truck,
  Pencil
} from 'lucide-react'

import { useTranslation } from 'react-i18next'

import {
  PARTY_ROLE_METHODS,
  PARTY_ROLE_TYPES,
  PARTY_ROLE_STATUSES,
  isCreatePartyRoleRequest,
  isUpdatePartyRoleRequest
} from '../../../../../shared/contracts/party-roles'

import type {
  PartyRoleType,
  PartyRoleStatus,
  PartyRoleRecord,
  PartyRoleValues
} from '../../../../../shared/contracts/party-roles'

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
  roleType: PartyRoleType
  description: string
  internalNotes: string
  isPreferred: boolean
}

type Editor = 'new' | PartyRoleRecord | null

const transitions: Record<
  PartyRoleStatus,
  readonly PartyRoleStatus[]
> = {
  ACTIVE: ['SUSPENDED', 'INACTIVE'],
  SUSPENDED: ['ACTIVE', 'INACTIVE'],
  INACTIVE: ['ACTIVE', 'ARCHIVED'],
  ARCHIVED: []
}

function draftOf(
  row: PartyRoleRecord | null,
  initialRole: PartyRoleType = 'CUSTOMER'
): Draft {
  return {
    roleType: row?.roleType ?? initialRole,
    description: row?.description ?? '',
    internalNotes: row?.internalNotes ?? '',
    isPreferred: row?.isPreferred ?? false
  }
}

function valuesOf(
  draft: Draft,
  allowNotes: boolean
): PartyRoleValues {
  return {
    description: optionalPartyText(draft.description),

    ...(allowNotes
      ? { internalNotes: optionalPartyText(draft.internalNotes) }
      : {}),

    isPreferred: draft.isPreferred
  }
}

export default function PartyRoleManager(
  props: PartySectionProps
): React.JSX.Element {
  const { party, canViewSensitive, canManageSensitive } = props

  const { t } = useTranslation('parties')

  const state = usePartySection<PartyRoleRecord>(
    props,
    PARTY_ROLE_METHODS.LIST,
    false
  )

  const canWrite = canWritePartySection(props)
  const allowNotes = canViewSensitive && canManageSensitive

  const [editor, setEditor] = useState<Editor>(null)
  const [draft, setDraft] = useState<Draft>(() => draftOf(null))

  const availableTypes = PARTY_ROLE_TYPES.filter(
    (type) => !state.allItems.some((row) => row.roleType === type)
  )

  function editable(row: PartyRoleRecord): boolean {
    return canWrite &&
      !row.isSystemProtected &&
      row.status !== 'ARCHIVED'
  }

  function open(row: PartyRoleRecord | null): void {
    if (
      !canWrite ||
      state.blocked ||
      (row && !editable(row)) ||
      (!row && availableTypes.length === 0)
    ) return

    setEditor(row ?? 'new')
    setDraft(draftOf(row, availableTypes[0] ?? 'CUSTOMER'))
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

  async function save(
    event: FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault()

    if (!editor || !canWrite || state.blocked) return

    if (editor !== 'new' && !editable(editor)) return

    const values = valuesOf(draft, allowNotes)

    if (editor === 'new') {
      if (!availableTypes.includes(draft.roleType)) {
        state.setMutationError('errors.CONFLICT')
        return
      }

      const request = {
        partyId: party.id,
        roleType: draft.roleType,
        ...values
      }

      if (!isCreatePartyRoleRequest(request)) {
        state.setMutationError('errors.INVALID_PAYLOAD')
        return
      }

      const saved = await state.execute(
        () => window.api.rpc.invoke<PartyRoleRecord>(
          PARTY_ROLE_METHODS.CREATE,
          request
        ),
        'roles.messages.created'
      )

      if (saved) setEditor(null)
    } else {
      const changes = partyChanges(
        valuesOf(draftOf(editor), allowNotes),
        values
      )

      if (Object.keys(changes).length === 0) {
        state.setNotice('roles.messages.noChanges')
        return
      }

      const request = {
        partyId: party.id,
        roleId: editor.id,
        version: editor.version,
        changes
      }

      if (!isUpdatePartyRoleRequest(request)) {
        state.setMutationError('errors.INVALID_PAYLOAD')
        return
      }

      const saved = await state.execute(
        () => window.api.rpc.invoke<PartyRoleRecord>(
          PARTY_ROLE_METHODS.UPDATE,
          request
        ),
        'roles.messages.updated'
      )

      if (saved) setEditor(null)
    }
  }

  async function changeStatus(
    row: PartyRoleRecord,
    next: PartyRoleStatus
  ): Promise<void> {
    if (
      !editable(row) ||
      state.blocked ||
      !transitions[row.status].includes(next)
    ) return

    if (!window.confirm(t('roles.messages.confirmStatus', {
      status: t(`roles.statuses.${next}`)
    }))) return

    if (
      next === 'ARCHIVED' &&
      !window.confirm(t('roles.messages.uniqueness'))
    ) return

    const saved = await state.execute(
      () => window.api.rpc.invoke<PartyRoleRecord>(
        PARTY_ROLE_METHODS.STATUS,
        {
          partyId: party.id,
          roleId: row.id,
          version: row.version,
          status: next
        }
      ),
      'roles.messages.statusChanged'
    )

    if (saved) setEditor(null)
  }

  const editorVisible = editor !== null &&
    canWrite &&
    (editor === 'new' || editable(editor))

  return (
    <PartySectionPanel
      {...state}
      name="roles"
      statuses={PARTY_ROLE_STATUSES}
      onStatusChange={state.changeFilter}
      onRefresh={state.refresh}
      onPageChange={state.changePage}
      addLabel="roles.actions.add"
      onAdd={
        canWrite &&
        !editorVisible &&
        availableTypes.length > 0
          ? () => open(null)
          : undefined
      }
      empty={state.items.length === 0}
      editor={editorVisible && (
        <form
          onSubmit={(event) => void save(event)}
          className={partyFormClass}
        >
          <h3 className="text-sm font-semibold text-content">
            {t(editor === 'new' ? 'roles.actions.add' : 'roles.actions.edit')}
          </h3>

          <fieldset
            disabled={state.saving}
            className="space-y-3 disabled:opacity-60"
          >
            <div>
              <p className="mb-2 text-xs font-semibold text-content-secondary">
                {t('roles.fields.roleType')}
              </p>

              <div
                role="group"
                aria-label={t('roles.fields.roleType')}
                className="grid gap-2 sm:grid-cols-2"
              >
                {(editor === 'new'
                  ? availableTypes
                  : [draft.roleType]
                ).map((type) => {
                  const Icon = type === 'CUSTOMER'
                    ? ShoppingBag
                    : Truck

                  const selected = draft.roleType === type

                  return (
                    <button
                      key={type}
                      type="button"
                      aria-pressed={selected}
                      disabled={editor !== 'new'}
                      onClick={() => change('roleType', type)}
                      className={`flex min-h-10 items-center justify-center gap-3 rounded-app-md border px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-brand ${
                        selected
                          ? 'border-brand bg-brand-soft text-brand'
                          : 'border-line text-content-secondary hover:bg-surface-secondary'
                      }`}
                    >
                      <Icon size={19} aria-hidden="true" />
                      {t(`roles.types.${type}`)}
                    </button>
                  )
                })}
              </div>
            </div>

            <PartyField label={t('roles.fields.description')}>
              <textarea
                rows={3}
                maxLength={500}
                value={draft.description}
                placeholder={t('roles.fields.description')}
                className={`${partyInputClass} py-2.5`}
                onChange={(event) => change('description', event.target.value)}
              />
            </PartyField>

            <label className="flex cursor-pointer items-center gap-3 text-sm text-content">
              <input
                type="checkbox"
                className="size-4 accent-brand"
                checked={draft.isPreferred}
                onChange={(event) =>
                  change('isPreferred', event.target.checked)
                }
              />

              {t('roles.fields.isPreferred')}
            </label>

            {allowNotes && (
              <details className="rounded-app-sm border border-line p-3">
                <summary className="cursor-pointer text-xs font-semibold text-content">
                  {t('roles.fields.internalNotes')}
                </summary>

                <div className="mt-3">
                  <PartyField label={t('roles.fields.internalNotes')}>
                    <textarea
                      rows={3}
                      maxLength={2000}
                      value={draft.internalNotes}
                      placeholder={t('roles.fields.internalNotes')}
                      className={`${partyInputClass} py-2.5`}
                      onChange={(event) =>
                        change('internalNotes', event.target.value)
                      }
                    />
                  </PartyField>
                </div>
              </details>
            )}
          </fieldset>

          <PartyFormActions
            saving={state.saving}
            disabled={
              state.blocked ||
              (
                editor === 'new' &&
                !availableTypes.includes(draft.roleType)
              )
            }
            onCancel={close}
          />
        </form>
      )}
    >
      {state.items.map((row) => {
        const Icon = row.roleType === 'CUSTOMER'
          ? ShoppingBag
          : Truck

        return (
          <article key={row.id} className={partyRowClass + " !gap-2 !p-2 items-center"}>
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-app-sm bg-surface-secondary text-content-secondary">
                <Icon size={21} aria-hidden="true" />
              </div>

              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-content">
                    {t(`roles.types.${row.roleType}`)}
                  </h3>

                  <PartyRowStatus name="roles" status={row.status} />
                </div>

                {row.description && (
                  <p className="whitespace-pre-wrap break-words text-sm text-content-secondary">
                    {row.description}
                  </p>
                )}

                {row.isPreferred && (
                  <p className="text-xs text-brand">
                    {t('roles.fields.isPreferred')}
                  </p>
                )}

                {canViewSensitive && row.internalNotes && (
                  <p className="whitespace-pre-wrap break-words text-xs text-content-secondary">
                    {row.internalNotes}
                  </p>
                )}

                {row.isSystemProtected && (
                  <p className="text-xs text-content-muted">
                    {t('roles.messages.protected')}
                  </p>
                )}
              </div>
            </div>

            {editable(row) && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={state.blocked || editorVisible}
                  className={`${partyButtonClass} min-w-10 px-2`}
                  onClick={() => open(row)}
                  title={t('roles.actions.edit')}
                  aria-label={t('roles.actions.edit')}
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
                    {t(`roles.actions.to.${next}`)}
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
