// src/renderer/src/features/warehouses/pages/WarehousesPage.tsx
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { Warehouse as WarehouseIcon } from 'lucide-react'

import type {
  WorkspaceContextResult,
  WorkspaceBranch
} from '../../../../../shared/contracts/workspace'

import {
  isMatchingWarehouseCentralState,
  isWarehouseCentralRequest
} from '../../../../../shared/contracts/warehouses'

import type {
  WarehouseRecord,
  WarehouseCentralState,
  WarehouseCentralRequest
} from '../../../../../shared/contracts/warehouses'

import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import { useSettings } from '../../settings/SettingsProvider'

import WarehouseListPanel from '../components/WarehouseListPanel'
import WarehouseInspector from '../components/WarehouseInspector'
import WarehouseForm from '../components/WarehouseForm'
import WarehouseStatusForm from '../components/WarehouseStatusForm'

import { warehousesApi } from '../hooks/useWarehouseCore'

import { useWarehouseDetail, useWarehouseMutation } from '../hooks/useWarehouseResources'

import { WAREHOUSE_UI_PERMISSIONS as P, warehousePanelText } from '../navigation'

import { ensureWarehouseTranslations } from '../routes'

type Editor =
  | { kind: 'create' }
  | {
      kind: 'edit' | 'status'
      record: WarehouseRecord
    }

interface WorkspaceProps {
  readonly context: WorkspaceContextResult
  readonly identityKey: string
}

function hasBranchPermission(
  context: WorkspaceContextResult,
  code: string,
  branch: WorkspaceBranch
): boolean {
  return context.permissions.some(
    (entry) =>
      entry.code === code &&
      (entry.scope === 'TENANT' ||
        (entry.scope === 'LEGAL_ENTITY' && entry.legalEntityId === branch.legalEntityId) ||
        (entry.scope === 'BRANCH' &&
          entry.legalEntityId === branch.legalEntityId &&
          entry.branchId === branch.id))
  )
}

interface BranchProps extends WorkspaceProps {
  readonly branch: WorkspaceBranch
  readonly branches: readonly WorkspaceBranch[]
  readonly pageSize: number
  readonly onChangeBranch: (branchId: string) => void
}

function WarehouseBranchWorkspace({
  context,
  identityKey,
  branch,
  branches,
  pageSize,
  onChangeBranch
}: BranchProps): React.JSX.Element {
  const { t, i18n } = useTranslation('warehouses')

  const text = warehousePanelText(i18n.language)

  const [selectedId, setSelectedId] = useState<string | null>(null)

  const [editor, setEditor] = useState<Editor | null>(null)

  const [revision, setRevision] = useState(0)

  const [confirmation, setConfirmation] = useState<string | null>(null)

  const [notice, setNotice] = useState<string | null>(null)

  const mutation = useWarehouseMutation()

  const can = (code: string): boolean => hasBranchPermission(context, code, branch)

  const canManage = can(P.MANAGE)
  const canStatus = can(P.STATUS_MANAGE)
  const canViewSensitive = can(P.SENSITIVE_VIEW)

  const canManageSensitive = canViewSensitive && can(P.SENSITIVE_MANAGE)

  const scope = {
    legalEntityId: branch.legalEntityId,
    branchId: branch.id
  }

  const matches = (row: WarehouseRecord): boolean =>
    row.tenantId === context.tenant.id &&
    row.legalEntityId === branch.legalEntityId &&
    row.branchId === branch.id

  const detail = useWarehouseDetail<WarehouseRecord>(
    identityKey,
    selectedId,

    (id) =>
      warehousesApi.get({
        warehouseId: id
      }),

    matches,
    revision
  )

  const current = !detail.loading && !detail.error ? detail.record : null

  const central = useWarehouseDetail<WarehouseCentralState>(
    `${identityKey}:${current?.version ?? 0}`,
    current?.id ?? null,

    async (id) => {
      if (!current || current.id !== id) {
        throw new Error('INVALID_REQUEST')
      }

      return warehousesApi.central({
        action: 'READ',
        warehouseId: id,
        version: current.version
      })
    },

    (value) => !!current && isMatchingWarehouseCentralState(value, current),

    revision
  )

  const centralText = i18n.language.startsWith('ps')
    ? {
        central: 'د شرکت مرکزي ګودام',
        other: 'عادي ګودام',
        none: 'مرکزي ګودام نه دی ټاکل شوی.',
        choose: 'مرکزي ګودام وټاکئ',
        confirm: 'د شرکت مرکزي ګودام ټاکنه تاییدوم.',
        changed: 'مرکزي ګودام وټاکل شو.',
        protected: 'له غیرفعالولو مخکې بل مرکزي ګودام وټاکئ.',
        ineligible: 'دا ګودام د مرکزي ګودام شرایط نه پوره کوي.',
        inventory: 'زېرمه وګورئ',
        stock: 'د زېرمې ثبت او سمون',
        transfers: 'د توکو لېږد'
      }
    : i18n.language.startsWith('en')
      ? {
          central: 'Company central warehouse',
          other: 'Ordinary warehouse',
          none: 'No central warehouse assigned.',
          choose: 'Set as central warehouse',
          confirm: 'I confirm the company central warehouse assignment.',
          changed: 'Central warehouse assigned.',
          protected: 'Assign another central warehouse before deactivation.',
          ineligible: 'This warehouse is not eligible to be central.',
          inventory: 'View inventory',
          stock: 'Opening stock and adjustments',
          transfers: 'Stock transfers'
        }
      : {
          central: 'گدام مرکزی شرکت',
          other: 'گدام عادی',
          none: 'هنوز گدام مرکزی تعیین نشده است.',
          choose: 'تعیین به‌عنوان گدام مرکزی',
          confirm: 'تعیین گدام مرکزی شرکت را تأیید می‌کنم.',
          changed: 'گدام مرکزی تعیین شد.',
          protected: 'پیش از غیرفعال‌سازی، گدام مرکزی دیگری تعیین کنید.',
          ineligible: 'این گدام شرایط گدام مرکزی را ندارد.',
          inventory: 'مشاهده موجودی',
          stock: 'ثبت و اصلاح موجودی',
          transfers: 'انتقال اجناس'
        }

  const canSetCentral =
    canManage &&
    canStatus &&
    context.permissions.some(
      (permission) => permission.code === 'settings.manage' && permission.scope === 'TENANT'
    )

  const centralState = !central.loading && !central.error ? central.record : null

  const confirmationKey = centralState
    ? `${centralState.id}:${centralState.warehouseVersion}:${centralState.settingsVersion}`
    : null

  const locked = !!editor || mutation.saving

  async function setCentral(): Promise<void> {
    if (
      locked ||
      !current ||
      !centralState ||
      !canSetCentral ||
      !centralState.eligible ||
      centralState.isCentral ||
      confirmationKey === null ||
      confirmation !== confirmationKey
    )
      return

    const request: WarehouseCentralRequest = {
      action: 'SET',
      warehouseId: current.id,
      version: current.version,
      settingsVersion: centralState.settingsVersion,
      confirmed: true
    }

    if (!isWarehouseCentralRequest(request)) {
      return
    }

    try {
      await mutation.execute(async () => {
        const result = await warehousesApi.central(request)

        if (
          !isMatchingWarehouseCentralState(result, current) ||
          !result.isCentral ||
          result.settingsVersion !== request.settingsVersion + 1
        ) {
          throw new Error('INTERNAL_ERROR')
        }
      })

      setConfirmation(null)
      setNotice('CENTRAL_CHANGED')
      setRevision((n) => n + 1)
    } catch {
      setConfirmation(null)
      central.refresh()
    }
  }

  function inventoryPath(row: WarehouseRecord, tab: string): string {
    return `/inventory?${new URLSearchParams({
      branchId: row.branchId,
      warehouseId: row.id,
      tab
    }).toString()}`
  }

  function select(row: WarehouseRecord): void {
    if (locked || !matches(row)) return

    if (selectedId === row.id) {
      detail.refresh()
    }

    setSelectedId(row.id)
    setNotice(null)
    setConfirmation(null)
    mutation.clearError()
  }

  function open(kind: 'edit' | 'status', row: WarehouseRecord): void {
    if (locked || !matches(row) || (kind === 'edit' ? !canManage : !canStatus)) return

    setSelectedId(row.id)
    setNotice(null)
    setConfirmation(null)
    mutation.clearError()

    setEditor({
      kind,
      record: row
    })
  }

  function saved(row: WarehouseRecord): void {
    if (!matches(row)) return

    setSelectedId(row.status === 'ARCHIVED' ? null : row.id)

    setNotice(editor?.kind === 'status' ? 'messages.statusChanged' : 'messages.saved')

    setEditor(null)
    setRevision((n) => n + 1)
  }

  function cancel(): void {
    setEditor(null)
    setRevision((n) => n + 1)
  }

  return (
    <main className="mx-auto w-full max-w-[1450px] space-y-5 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <WarehouseIcon size={23} aria-hidden="true" />
          </span>

          <div>
            <h1 className="text-2xl font-bold">{t('title')}</h1>

            <p className="text-sm text-content-secondary">{text.subtitle}</p>
          </div>
        </div>

        <label className="min-w-[200px] space-y-1 text-sm">
          <span className="block text-xs text-content-secondary">{text.branch}</span>

          <select
            value={branch.id}
            disabled={locked}
            onChange={(event) => {
              if (branches.some((row) => row.id === event.target.value)) {
                onChangeBranch(event.target.value)
              }
            }}
            className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 disabled:opacity-50"
          >
            {branches.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
                {' · '}
                {row.code}
              </option>
            ))}
          </select>
        </label>
      </header>

      {notice && (
        <p role="status" className="rounded-xl border border-line bg-surface p-3 text-sm">
          {notice === 'CENTRAL_CHANGED' ? centralText.changed : t(notice)}
        </p>
      )}

      <WarehouseListPanel
        identityKey={identityKey}
        scope={scope}
        pageSize={pageSize}
        revision={revision}
        selectedId={selectedId}
        canManage={canManage}
        canManageStatus={canStatus}
        interactionLocked={locked}
        onSelect={select}

        onRefresh={() => {
          detail.refresh()
          central.refresh()
        }}

        onCreate={() => {
          if (!locked && canManage) {
            setNotice(null)

            setEditor({
              kind: 'create'
            })
          }
        }}

        onEdit={(row) => open('edit', row)}
        onChangeStatus={(row) => open('status', row)}
      >
        {editor && (
          <section
            className="space-y-4 rounded-xl border border-line bg-surface-secondary/30 p-4 sm:p-5"
            aria-label={t('actions.edit')}
          >
            <h3 className="text-lg font-bold">
              {editor.kind === 'status'
                ? t('forms.changeStatus')
                : t(editor.kind === 'create' ? 'forms.create' : 'forms.edit', {
                    resource: t('resources.warehouse')
                  })}
            </h3>

            {editor.kind === 'status' ? (
              <WarehouseStatusForm
                identityKey={identityKey}
                record={editor.record}
                canManageStatus={canStatus}
                onSaved={saved}
                onCancel={cancel}
              />
            ) : (
              <WarehouseForm
                identityKey={identityKey}

                record={editor.kind === 'edit' ? editor.record : null}

                legalEntityId={branch.legalEntityId}
                branchId={branch.id}
                canManage={canManage}
                canManageSensitive={canManageSensitive}
                onSaved={saved}
                onCancel={cancel}
              />
            )}
          </section>
        )}

        {!editor && selectedId && (
          <div className="space-y-3">
            {detail.loading && (
              <p role="status" className="text-sm text-content-secondary">
                {t('messages.loading')}
              </p>
            )}

            {detail.error && (
              <p role="alert" className="text-sm text-danger">
                {t(detail.error)}
              </p>
            )}

            {detail.record && (
              <WarehouseInspector
                warehouse={detail.record}
                canViewSensitive={canViewSensitive}

                canCheckIntegrity={canStatus && !detail.loading}
              />
            )}

            {current && (
              <section className="space-y-3 rounded-xl border border-line p-4">
                {central.loading && <p role="status">{t('messages.loading')}</p>}

                {central.error && (
                  <p role="alert" className="text-sm text-danger">
                    {t(central.error)}
                  </p>
                )}

                {centralState && (
                  <>
                    <p className="font-semibold">
                      {centralState.isCentral ? centralText.central : centralText.other}
                    </p>

                    {!centralState.configured && (
                      <p className="text-sm text-content-secondary">{centralText.none}</p>
                    )}

                    {centralState.isCentral && (
                      <p className="text-sm text-content-secondary">{centralText.protected}</p>
                    )}

                    {canSetCentral &&
                      !centralState.isCentral &&
                      (centralState.eligible ? (
                        <div className="space-y-2">
                          <label className="flex items-center gap-2 text-sm">
                            <input
                              type="checkbox"
                              disabled={locked}

                              checked={confirmationKey !== null && confirmation === confirmationKey}

                              onChange={(event) =>
                                setConfirmation(event.target.checked ? confirmationKey : null)
                              }
                            />

                            {centralText.confirm}
                          </label>

                          <button
                            type="button"

                            disabled={locked || confirmation !== confirmationKey}

                            onClick={() => void setCentral()}

                            className="min-h-10 rounded-xl bg-brand px-3 text-sm font-semibold text-white disabled:opacity-50"
                          >
                            {centralText.choose}
                          </button>
                        </div>
                      ) : (
                        <p className="text-sm text-content-secondary">{centralText.ineligible}</p>
                      ))}
                  </>
                )}

                {mutation.error && (
                  <p role="alert" className="text-sm text-danger">
                    {t(mutation.error)}
                  </p>
                )}

                {!locked && can('inventory.view') && current.status !== 'ARCHIVED' && (
                  <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                    {can('inventory.balances.view') && (
                      <Link
                        className="rounded-lg border border-line px-3 py-2 text-sm"
                        to={inventoryPath(current, 'balances')}
                      >
                        {centralText.inventory}
                      </Link>
                    )}

                    {can('inventory.counts.view') && can('inventory.adjustments.view') && (
                      <Link
                        className="rounded-lg border border-line px-3 py-2 text-sm"
                        to={inventoryPath(current, 'countsAndAdjustments')}
                      >
                        {centralText.stock}
                      </Link>
                    )}

                    {can('inventory.transfers.view') && (
                      <Link
                        className="rounded-lg border border-line px-3 py-2 text-sm"
                        to={inventoryPath(current, 'transfers')}
                      >
                        {centralText.transfers}
                      </Link>
                    )}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </WarehouseListPanel>
    </main>
  )
}

function WarehouseWorkspace({ context, identityKey }: WorkspaceProps): React.JSX.Element {
  const { t } = useTranslation('warehouses')

  const { snapshot } = useSettings()

  const configuredSize = snapshot?.preferences.defaultPageSize ?? 25

  const pageSize = Number.isSafeInteger(configuredSize)
    ? Math.max(1, Math.min(100, configuredSize))
    : 25

  const branches = useMemo(
    () => context.branches.filter((branch) => hasBranchPermission(context, P.VIEW, branch)),
    [context]
  )

  const [requestedBranchId, setRequestedBranchId] = useState<string | null>(context.activeBranchId)

  const branch =
    branches.find((row) => row.id === requestedBranchId) ??
    branches.find((row) => row.id === context.activeBranchId) ??
    branches[0]

  if (!branch) {
    return (
      <p role="alert" className="rounded-xl border border-line bg-surface p-5">
        {t('errors.ACCESS_DENIED')}
      </p>
    )
  }

  const permissionKey = JSON.stringify(
    context.permissions.map((permission) => JSON.stringify(permission)).sort()
  )

  const key = `${identityKey}:${branch.legalEntityId}:${branch.id}:${permissionKey}`

  return (
    <WarehouseBranchWorkspace
      key={key}
      identityKey={key}
      context={context}
      branch={branch}
      branches={branches}
      pageSize={pageSize}
      onChangeBranch={setRequestedBranchId}
    />
  )
}

export default function WarehousesPage(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    ensureWarehouseTranslations()
    setReady(true)
  }, [])

  if (!ready) return null

  return (
    <WorkspaceLayout>
      {({ auth, workspace }) => {
        const key = `${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}`

        return (
          <WarehouseWorkspace
            key={`${key}:${workspace.activeBranchId ?? ''}`}
            identityKey={key}
            context={workspace}
          />
        )
      }}
    </WorkspaceLayout>
  )
}
