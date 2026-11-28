// src/renderer/src/features/warehouses/components/WarehouseStatusForm.tsx
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { isWarehouseStatusRequest } from '../../../../../shared/contracts/warehouses'

import type {
  WarehouseRecord,
  WarehouseChangeableStatus,
  WarehouseStatus
} from '../../../../../shared/contracts/warehouses'

import { warehousesApi } from '../hooks/useWarehouseCore'

import { useWarehouseMutation } from '../hooks/useWarehouseResources'

import { warehousePanelText } from '../navigation'

const transitions: Readonly<Record<WarehouseStatus, readonly WarehouseChangeableStatus[]>> = {
  DRAFT: ['ACTIVE', 'ARCHIVED'],
  ACTIVE: ['PAUSED', 'CLOSED', 'ARCHIVED'],
  PAUSED: ['ACTIVE', 'CLOSED', 'ARCHIVED'],
  CLOSED: ['ARCHIVED'],
  ARCHIVED: []
}

export interface WarehouseStatusFormProps {
  readonly identityKey: string
  readonly record: WarehouseRecord
  readonly canManageStatus: boolean

  readonly onSaved: (record: WarehouseRecord) => void

  readonly onCancel: () => void
}

function Content({
  record,
  canManageStatus,
  onSaved,
  onCancel
}: WarehouseStatusFormProps): React.JSX.Element {
  const { t, i18n } = useTranslation('warehouses')

  const text = warehousePanelText(i18n.language)

  const allowed = !canManageStatus || record.isSystemProtected ? [] : transitions[record.status]

  const [status, setStatus] = useState<WarehouseChangeableStatus | ''>('')

  const [confirmed, setConfirmed] = useState(false)

  const mutation = useWarehouseMutation()

  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true

    return () => {
      mounted.current = false
    }
  }, [])

  const names = {
    ACTIVE: text.activate,
    PAUSED: text.pause,
    CLOSED: text.close,
    ARCHIVED: text.remove
  }

  const warnings = {
    ACTIVE: text.statusHelp,
    PAUSED: text.pauseHelp,
    CLOSED: text.closeHelp,
    ARCHIVED: text.removeHelp
  }

  async function save(): Promise<void> {
    if (!status || !allowed.includes(status) || !confirmed || mutation.saving) return

    const request = {
      warehouseId: record.id,
      version: record.version,
      status,

      reasonCode: `WAREHOUSE_${status}`
    }

    if (!isWarehouseStatusRequest(request)) {
      return
    }

    try {
      const result = await mutation.execute(async () => {
        const row = await warehousesApi.changeStatus(request)

        if (
          !row ||
          row.id !== record.id ||
          row.tenantId !== record.tenantId ||
          row.legalEntityId !== record.legalEntityId ||
          row.branchId !== record.branchId ||
          row.code !== record.code ||
          row.status !== status ||
          row.version !== record.version + 1
        ) {
          throw new Error('INTERNAL_ERROR')
        }

        return row
      })

      if (mounted.current) {
        onSaved(result)
      }
    } catch {}
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <p className="font-semibold">
        {record.name}

        {' · '}

        <bdi>{record.code}</bdi>
      </p>

      <p className="text-sm text-content-secondary">{text.statusHelp}</p>

      <fieldset disabled={mutation.saving || !allowed.length} className="space-y-3">
        {!allowed.length && <p>{text.noAction}</p>}

        <div className="grid gap-2 sm:grid-cols-2">
          {allowed.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              onClick={() => {
                setStatus(value)
                setConfirmed(false)
                mutation.clearError()
              }}
              className={`min-h-11 rounded-xl border px-3 text-sm font-medium ${
                status === value ? 'border-brand bg-brand-soft text-brand' : 'border-line'
              } ${value === 'ARCHIVED' ? 'text-danger' : ''}`}
            >
              {names[value]}
            </button>
          ))}
        </div>

        {status && (
          <div className="space-y-3 rounded-xl border border-line p-3">
            <p className="text-sm text-content-secondary">{warnings[status]}</p>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
                className="size-4 accent-brand"
              />

              {text.confirm}
            </label>
          </div>
        )}
      </fieldset>

      {mutation.error && (
        <p role="alert" className="text-sm text-danger">
          {mutation.error === 'errors.CONFLICT' ? text.blocked : t(mutation.error)}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          disabled={mutation.saving}
          onClick={onCancel}
          className="min-h-11 rounded-xl border border-line px-4"
        >
          {t('actions.cancel')}
        </button>

        <button
          type="submit"
          disabled={!status || !confirmed || !allowed.includes(status) || mutation.saving}
          className={`min-h-11 rounded-xl px-4 font-semibold text-white disabled:opacity-50 ${
            status === 'ARCHIVED' ? 'bg-danger' : 'bg-brand'
          }`}
        >
          {mutation.saving ? t('actions.saving') : t('actions.confirm')}
        </button>
      </div>
    </form>
  )
}

export default function WarehouseStatusForm(props: WarehouseStatusFormProps): React.JSX.Element {
  return (
    <Content
      key={JSON.stringify([
        props.identityKey,
        props.record.id,
        props.record.version,
        props.canManageStatus
      ])}
      {...props}
    />
  )
}
