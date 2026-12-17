// src/renderer/src/features/catalog/components/CategoryDialogs.tsx

import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Check, Eye, FolderPlus, Pencil, Power, RefreshCw, Star, Trash2, X } from 'lucide-react'
import { catalogCategoryValidationError, isCatalogCategorySourceDescription } from '../../../../../shared/contracts/catalog'
import type { CatalogCategory, CatalogCategoryCreateRequest, CatalogCategoryDeletePreview, CatalogCategoryStatus } from '../../../../../shared/contracts/catalog'
import { catalogApi, catalogErrorKey } from '../hooks/useCatalog'

export type CategoryDialogState =
  | { mode: 'create' }
  | { mode: 'view' | 'edit' | 'delete'; record: CatalogCategory }
  | { mode: 'status'; record: CatalogCategory; status: CatalogCategoryStatus }

interface Props {
  state: CategoryDialogState
  busy: boolean
  stale: boolean
  onClose: () => void
  onSubmit: (values?: CatalogCategoryCreateRequest, preview?: CatalogCategoryDeletePreview) => Promise<void>
}

const field = 'w-full min-h-11 rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const iconButton = 'inline-flex size-10 shrink-0 items-center justify-center rounded-app-md border border-line text-content-secondary hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40'

export default function CategoryDialogs({ state, busy, stale, onClose, onSubmit }: Props): React.JSX.Element {
  const { t, i18n } = useTranslation('catalog')
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const record = state.mode === 'create' ? null : state.record
  const editor = state.mode === 'create' || state.mode === 'edit'
  const descriptionNeedsReview = Boolean(record?.descriptionNeedsReview || isCatalogCategorySourceDescription(record?.description))
  const [values, setValues] = useState<CatalogCategoryCreateRequest>(() => ({ name: record?.name ?? '', description: descriptionNeedsReview ? null : record?.description ?? null, isFeatured: record?.isFeatured ?? false }))
  const [preview, setPreview] = useState<CatalogCategoryDeletePreview | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [previewRevision, setPreviewRevision] = useState(0)
  const [confirmed, setConfirmed] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submitting = useRef(false)
  const active = useRef(false)
  const action = state.mode === 'status' ? state.status === 'ACTIVE' ? 'activate' : 'deactivate' : null
  const heading = state.mode === 'create' ? 'addCategory' : state.mode === 'edit' ? 'editCategory' : state.mode === 'delete' ? 'deleteCategory' : state.mode === 'view' ? 'categoryDetails' : action ?? 'changeStatus'
  const Icon = state.mode === 'create' ? FolderPlus : state.mode === 'edit' ? Pencil : state.mode === 'delete' ? Trash2 : state.mode === 'view' ? Eye : Power
  const deleteBlocked = state.mode === 'delete' && (!preview || !confirmed || previewError !== null)
  const deleteId = state.mode === 'delete' ? state.record.id : null

  useEffect(() => {
    if (!deleteId) return
    let cancelled = false
    setPreview(null)
    setPreviewError(null)
    setConfirmed(false)
    setError(null)
    void catalogApi.categories.deletePreview({ id: deleteId }).then((result) => {
      if (!cancelled) setPreview(result)
    }).catch((caught: unknown) => {
      if (!cancelled) setPreviewError(catalogErrorKey(caught))
    })
    return () => { cancelled = true }
  }, [deleteId, previewRevision])

  useEffect(() => {
    active.current = true
    const element = dialogRef.current
    if (element && !element.open) element.showModal()
    return () => {
      active.current = false
      if (element?.open) element.close()
    }
  }, [])

  function formatDate(value: string): string {
    const date = new Date(value)
    if (!Number.isFinite(date.getTime())) return '—'
    const language = i18n.language === 'fa' ? 'fa-AF' : i18n.language === 'ps' ? 'ps-AF' : 'en'
    return new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (busy || stale || submitting.current || state.mode === 'view' || deleteBlocked) return
    const normalized = { ...values, name: values.name.trim(), description: values.description?.trim() || null }
    const problem = editor ? catalogCategoryValidationError(normalized) : null
    setError(problem)
    if (problem) return
    submitting.current = true
    try {
      await onSubmit(editor ? normalized : undefined, state.mode === 'delete' ? preview ?? undefined : undefined)
    } catch (caught: unknown) {
      if (active.current) {
        setError(catalogErrorKey(caught))
        if (state.mode === 'delete') { setPreview(null); setConfirmed(false); setPreviewError(catalogErrorKey(caught)) }
      }
    } finally {
      submitting.current = false
    }
  }

  return (
    <dialog ref={dialogRef} aria-labelledby={titleId} dir={i18n.dir()} onCancel={(event) => { event.preventDefault(); if (!busy && !submitting.current) onClose() }} className="fixed inset-0 m-auto max-h-[calc(100%-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-app-lg border border-line bg-surface p-0 text-content shadow-2xl backdrop:bg-black/50">
      <div className="flex items-center gap-3 border-b border-line p-4">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-app-md bg-surface-secondary text-content-secondary"><Icon size={21} aria-hidden="true" /></span>
        <div className="min-w-0 flex-1"><h3 id={titleId} className="text-base font-semibold">{t(heading)}</h3>{record && <p className="mt-1 break-words text-xs text-content-muted">{record.name} · <bdi>{record.code}</bdi></p>}</div>
        <button type="button" disabled={busy} onClick={onClose} title={t('close')} aria-label={t('close')} className={iconButton}><X size={18} aria-hidden="true" /></button>
      </div>
      {state.mode === 'view' && record ? (
        <div className="space-y-3 p-4">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-xs text-content-muted">{t('name')}</dt><dd className="mt-1 break-words font-medium">{record.name}</dd></div>
            <div><dt className="text-xs text-content-muted">{t('code')}</dt><dd className="mt-1 font-medium"><bdi>{record.code}</bdi></dd></div>
            <div><dt className="text-xs text-content-muted">{t('status')}</dt><dd className="mt-1 font-medium">{t(record.status === 'ARCHIVED' ? 'legacyInactiveCategory' : record.status.toLowerCase())}</dd></div>
            <div><dt className="text-xs text-content-muted">{t('productCount')}</dt><dd className="mt-1 tabular-nums">{record.productCount}</dd></div>
            <div><dt className="text-xs text-content-muted">{t('childCount')}</dt><dd className="mt-1 tabular-nums">{record.childCount}</dd></div>
            <div><dt className="text-xs text-content-muted">{t('featured')}</dt><dd className="mt-1">{t(record.isFeatured ? 'yes' : 'no')}</dd></div>
            <div><dt className="text-xs text-content-muted">{t('createdAt')}</dt><dd className="mt-1">{formatDate(record.createdAt)}</dd></div>
            <div><dt className="text-xs text-content-muted">{t('updatedAt')}</dt><dd className="mt-1">{formatDate(record.updatedAt)}</dd></div>
          </dl>
          <div className="border-t border-line pt-3"><p className="text-xs text-content-muted">{t('description')}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">{descriptionNeedsReview ? t('categoryDescriptionReview') : record.description ?? '—'}</p></div>
        </div>
      ) : (
        <form onSubmit={(event) => void submit(event)} className="space-y-3 p-4">
          {editor ? <>
            <label className="block"><span className="mb-2 block text-xs font-semibold text-content-secondary">{t('name')} *</span><input required minLength={2} maxLength={160} disabled={busy || stale} value={values.name} onChange={(event) => setValues((old) => ({ ...old, name: event.target.value }))} placeholder={t('categoryNamePlaceholder')} className={field} /></label>
            {descriptionNeedsReview && <p role="status" className="text-sm text-content-secondary">{t('categoryDescriptionReview')}</p>}
            <label className="block"><span className="mb-2 block text-xs font-semibold text-content-secondary">{t('description')}</span><textarea rows={4} maxLength={4000} disabled={busy || stale} value={values.description ?? ''} onChange={(event) => setValues((old) => ({ ...old, description: event.target.value || null }))} className={`${field} resize-y py-3`} /></label>
            <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" disabled={busy || stale} checked={values.isFeatured} onChange={(event) => setValues((old) => ({ ...old, isFeatured: event.target.checked }))} className="size-4 accent-brand" /><Star size={16} aria-hidden="true" />{t('featured')}</label>
            {state.mode === 'create' && <p className="text-xs text-content-muted">{t('automaticCodeHint')}</p>}
          </> : state.mode === 'delete' ? <div className="space-y-3">
            {previewError ? <div role="alert" className="space-y-2 rounded-app-md border border-line p-3 text-sm text-danger"><p>{t(previewError)}</p><button type="button" disabled={busy || stale} onClick={() => setPreviewRevision((old) => old + 1)} className={iconButton} aria-label={t('refresh')} title={t('refresh')}><RefreshCw size={17} aria-hidden="true" /></button></div> : !preview ? <p role="status" className="text-sm text-content-secondary">{t('categoryDeleteChecking')}</p> : <>
              <div className="flex items-start gap-2 rounded-app-md border border-line p-3 text-sm text-danger"><AlertTriangle size={19} className="shrink-0" aria-hidden="true" /><p>{t(preview.productCount > 0 ? 'confirmDeleteCategoryProducts' : 'confirmDeleteCategory', { count: preview.productCount })}</p></div>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={busy || stale} onChange={(event) => setConfirmed(event.target.checked)} className="mt-1 size-4 accent-brand" />{t('categoryDeleteConfirm')}</label>
            </>}
          </div> : <p className="text-sm leading-6 text-content-secondary">{t(action === 'activate' ? 'confirmActivate' : 'confirmDeactivate')}</p>}

          {((error && !previewError) || stale) && <p role="alert" className="rounded-app-md border border-line p-3 text-sm text-danger">{t(stale ? 'errors.conflict' : error ?? 'errors.unknown')}</p>}
          <div className="flex justify-end gap-2 border-t border-line pt-3">
            <button type="button" disabled={busy} onClick={onClose} title={t('cancel')} aria-label={t('cancel')} className={iconButton}><X size={17} aria-hidden="true" /></button>
            <button type="submit" disabled={busy || stale || deleteBlocked} className={`inline-flex min-h-10 items-center gap-2 rounded-app-md px-4 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40 ${state.mode === 'delete' ? 'bg-red-700 hover:bg-red-800' : 'bg-brand'}`}><Check size={17} aria-hidden="true" />{t(busy ? 'saving' : editor ? 'save' : state.mode === 'delete' ? 'deleteCategory' : 'confirm')}</button>
          </div>
        </form>
      )}
    </dialog>
  )
}
