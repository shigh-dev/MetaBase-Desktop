// src/renderer/src/features/parties/components/PartyListTable.tsx
import { Building2, Eye, Pencil, Trash2, UserRound, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PartyRecord, PartyStatus } from '../../../../../shared/contracts/parties'

import { PartyCompactBalances } from './PartyAccountSummary'
import type { PartyFinancialAccountSummary } from '../../../../../shared/contracts/party-opening'
export type PartyListPresentation = Pick<PartyRecord,'id'|'code'|'displayName'|'status'> & Partial<Pick<PartyRecord,'type'|'primaryPhone'|'activeRoles'>>
const iconButton = 'inline-flex size-8 shrink-0 items-center justify-center rounded-app-sm border border-line text-content-secondary hover:bg-surface-secondary hover:text-content focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const statusStyles: Record<PartyStatus, string> = {
  ACTIVE: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',

  DRAFT: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',

  ON_HOLD: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',

  BLOCKED: 'bg-red-500/10 text-red-700 dark:text-red-300',

  INACTIVE: 'bg-surface-secondary text-content-secondary',

  MERGED: 'bg-surface-secondary text-content-secondary',

  ARCHIVED: 'bg-surface-secondary text-content-muted'
}

export function PartyStatusLabel({ party }: { party: PartyListPresentation }): React.JSX.Element {
  const { t } = useTranslation('parties')

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${statusStyles[party.status]}`}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />

      {t(`statuses.${party.status}`)}
    </span>
  )
}

export function PartyRoleLabels({ party }: { party: PartyListPresentation }): React.JSX.Element {
  const { t } = useTranslation('parties')

  const roles = party.activeRoles ?? []

  return (
    <div className="flex flex-wrap gap-1.5">
      {roles.map((role) => (
        <span
          key={role}
          className="rounded-app-sm bg-surface-secondary px-2 py-0.5 text-xs font-medium text-content"
        >
          {t(`roles.types.${role}`)}
        </span>
      ))}

      {roles.length === 0 && <span className="text-content-muted">—</span>}
    </div>
  )
}

export default function PartyListTable<T extends PartyListPresentation>({items,onOpen,onEdit,canEdit,onDelete,canDelete,deleteLabel,deleteDisabled,financial,showFinancial}:{items:readonly T[];onOpen:(party:T)=>void;onEdit?:(party:T)=>void;canEdit?:(party:T)=>boolean;onDelete?:(party:T)=>void;canDelete?:(party:T)=>boolean;deleteLabel?:string;deleteDisabled?:boolean;financial?:Record<string,readonly PartyFinancialAccountSummary[]>;showFinancial?:boolean}):React.JSX.Element {
 const {t}=useTranslation('parties')
 return (
            <div className="mb-table-scroll overflow-x-auto">
              <table className="mb-pro-table text-start w-full min-w-[600px] text-[13px]">
                <thead className="text-content-secondary border-b border-line bg-surface-secondary">
                  <tr>
                    {[
                      'fields.displayName',
                      'roles.fields.roleType',
                      'fields.contact',
                      'fields.status',
                      ...(showFinancial?['opening.balance']:[]),
                      'sections.actions'
                    ].map((key) => (
                      <th
                        key={key}
                        scope="col"
                        className="whitespace-nowrap px-3 py-2 text-start text-xs font-semibold text-content-secondary"
                      >
                        {t(key)}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody className="divide-y divide-line">
                  {items.map((party) => {
                    const Icon = party.type === 'ORGANIZATION' ? Building2 : party.type === 'PERSON' ? UserRound : Users

                    return (
                      <tr key={party.id} className="cursor-pointer transition-colors hover:bg-surface-hover focus-within:bg-surface-secondary/60" onClick={(event) => {
                        if (!(event.target instanceof Element) || event.target.closest('button,a,input,select,textarea')) return
                        onOpen(party)
                      }}>
                        <td className="min-w-48 px-3 py-2">
                          <div className="flex items-center gap-3">
                            <div className="flex size-8 shrink-0 items-center justify-center rounded-app-sm bg-surface-secondary text-content-secondary">
                              <Icon size={17} aria-hidden="true" />
                            </div>

                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onOpen(party)}
                                className="break-words text-start font-semibold text-content hover:text-brand focus-visible:outline-2 focus-visible:outline-brand"
                              >
                                {party.displayName}
                              </button>

                              <div className="mt-1 text-xs text-content-secondary">
                                <bdi>{party.code}</bdi>
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-3 py-2">
                          <PartyRoleLabels party={party} />
                        </td>

                        <td className="whitespace-nowrap px-3 py-2 text-xs text-content-secondary">
                          <bdi>{party.primaryPhone ?? '—'}</bdi>
                        </td>

                        <td className="px-3 py-2">
                          <PartyStatusLabel party={party} />
                        </td>

                        {showFinancial&&<td className="px-3 py-2">{financial?.[party.id]?<PartyCompactBalances accounts={financial[party.id]}/>:<span className="text-content-muted">—</span>}</td>}
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              className={iconButton}
                              title={t('actions.view')}
                              aria-label={`${t('actions.view')}: ${party.displayName}`}
                              onClick={() => onOpen(party)}
                            >
                              <Eye size={16} />
                            </button>

                            {onEdit && canEdit?.(party) && (
                              <button
                                type="button"
                                className={iconButton}
                                title={t('actions.edit')}
                                aria-label={`${t('actions.edit')}: ${party.displayName}`}
                                onClick={() => onEdit?.(party)}
                              >
                                <Pencil size={16} />
                              </button>
                            )}
                            {onDelete && canDelete?.(party) && (
                              <button type="button" className={iconButton + ' hover:text-red-600'}
                                title={deleteLabel} aria-label={`${deleteLabel}: ${party.displayName}`}
                                disabled={deleteDisabled} onClick={() => onDelete(party)}>
                                <Trash2 size={16} aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

 )
}
