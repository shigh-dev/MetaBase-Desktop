// src/renderer/src/features/warehouses/components/WarehouseDeleteDialog.tsx
import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { AlertTriangle, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { WarehouseRecord, WarehouseDeleteBlockReason } from '../../../../../shared/contracts/warehouses'
import { isWarehouseDeleteRequest } from '../../../../../shared/contracts/warehouses'
import { warehousesApi } from '../hooks/useWarehouseCore'
import { useWarehouseMutation } from '../hooks/useWarehouseResources'

interface WarehouseDeleteDialogProps {
  readonly record: WarehouseRecord
  readonly identityKey: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly canDelete: boolean
  readonly onDeleted: (record: WarehouseRecord) => void
  readonly onCancel: () => void
  readonly onRefresh: () => void
}

export default function WarehouseDeleteDialog({ record, identityKey, legalEntityId, branchId, canDelete, onDeleted, onCancel, onRefresh }: WarehouseDeleteDialogProps): React.JSX.Element {
  const { t } = useTranslation('warehouses')
  const title = useId()
  const description = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const mounted = useRef(false)
  const busy = useRef(false)
  const [confirmed, setConfirmed] = useState(false)
  const [blocked, setBlocked] = useState<WarehouseDeleteBlockReason | null>(null)
  const mutation = useWarehouseMutation()

  useEffect(() => {
    mounted.current = true
    const element = dialog.current
    if (element && !element.open) element.showModal()
    return () => {
      mounted.current = false
      if (element?.open) element.close()
    }
  }, [])

  const allowed = canDelete && !record.isSystemProtected && record.archivedAt === null &&
    record.status !== 'ARCHIVED' && record.tenantId === identityKey.split(':')[0] &&
    record.legalEntityId === legalEntityId && record.branchId === branchId &&
    isWarehouseDeleteRequest({ warehouseId: record.id, version: record.version })

  const cancel = (): void => { if (!busy.current) onCancel() }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!allowed || !confirmed || busy.current || blocked) return
    busy.current = true
    try {
      const result = await mutation.execute(async () => {
        const result = await warehousesApi.delete({ warehouseId: record.id, version: record.version })
        if (result.status === 'DELETED' && (
          result.record.id !== record.id || result.record.tenantId !== record.tenantId ||
          result.record.legalEntityId !== record.legalEntityId || result.record.branchId !== record.branchId ||
          result.record.code !== record.code || result.record.version !== record.version + 1
        )) throw new Error('INTERNAL_ERROR')
        return result
      })
      if (!mounted.current) return
      if (result.status === 'BLOCKED') {
        setBlocked(result.reason)
        setConfirmed(false)
        return
      }
      onDeleted(result.record)
    } catch {
      if (mounted.current) setConfirmed(false)
    } finally {
      busy.current = false
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby={title} aria-describedby={description}
      onCancel={event => { event.preventDefault(); cancel() }}
      className="fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-md rounded-app-lg border border-line bg-surface p-0 text-content shadow-app-md backdrop:bg-black/50">
      <form onSubmit={event => void submit(event)} className="space-y-3 p-4">
        <header className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-app-md bg-danger/10 text-danger"><Trash2 size={22} aria-hidden="true" /></span>
          <h2 id={title} className="min-w-0 flex-1 text-lg font-bold">{t('ui.delete')}</h2>
          <button type="button" title={t('actions.close')} aria-label={t('actions.close')} disabled={mutation.saving} onClick={cancel} className="rounded-app-sm p-2 text-content-secondary hover:bg-surface-hover disabled:opacity-50"><X size={18} aria-hidden="true" /></button>
        </header>
        <div className="min-w-0 rounded-app-md border border-line bg-surface-secondary p-3">
          <p className="break-words font-semibold">{record.name}</p><bdi className="text-xs text-content-muted">{record.code}</bdi>
        </div>
        <p id={description} className="flex items-start gap-2 text-sm text-content-secondary"><AlertTriangle size={18} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />{t('ui.deleteWarning')}</p>
        {!allowed && <p role="alert" className="text-sm text-danger">{t('errors.ACCESS_DENIED')}</p>}
        {blocked && <p role="alert" className="rounded-app-sm bg-danger/10 p-3 text-sm text-danger">{t(`ui.deleteBlocked.${blocked}`)}</p>}
        {mutation.error && <p role="alert" className="rounded-app-sm bg-danger/10 p-3 text-sm text-danger">{t(mutation.error)}</p>}
        {!blocked && allowed && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-danger" checked={confirmed} disabled={mutation.saving} onChange={event => setConfirmed(event.target.checked)} />
            {t('ui.confirmDelete')}
          </label>
        )}
        <footer className="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
          <button autoFocus type="button" disabled={mutation.saving} onClick={cancel} className="min-h-10 rounded-app-sm border border-line px-4 text-sm hover:bg-surface-hover disabled:opacity-50">{t('actions.cancel')}</button>
          {blocked || mutation.error === 'errors.CONFLICT' ? (
            <button type="button" onClick={onRefresh} className="min-h-10 rounded-app-sm bg-brand px-4 text-sm font-semibold text-on-brand">{t('actions.refresh')}</button>
          ) : (
            <button type="submit" disabled={!allowed || !confirmed || mutation.saving} className="inline-flex min-h-10 items-center gap-2 rounded-app-sm bg-danger px-4 text-sm font-semibold text-white disabled:opacity-50"><Trash2 size={16} aria-hidden="true" />{t(mutation.saving ? 'ui.deleting' : 'ui.delete')}</button>
          )}
        </footer>
      </form>
    </dialog>
  )
}
