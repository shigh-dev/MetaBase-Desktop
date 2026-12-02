// src/renderer/src/features/catalog/components/CategoryManager.tsx

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CircleCheck, CircleMinus, Eye, Folder, FolderTree, LockKeyhole, Pencil, Plus, Power, RefreshCw, Search, Star, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { CatalogCategory, CatalogCategoryCreateRequest, CatalogCategoryDeletePreview, CatalogListStatus } from '../../../../../shared/contracts/catalog'
import { catalogApi, catalogErrorKey, useCategoryList, useCatalogMutation } from '../hooks/useCatalog'
import CatalogTable from './CatalogTable'
import type { CatalogTableColumn } from './CatalogTable'
import CategoryDialogs from './CategoryDialogs'
import type { CategoryDialogState } from './CategoryDialogs'

interface CategoryManagerProps {
  identityKey: string
  pageSize: number
  canManage: boolean
}

const statuses: readonly CatalogListStatus[] = ['ALL', 'ACTIVE', 'INACTIVE']
const iconButton = 'inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-line text-content-secondary hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-40'

function StatusIcon({ status }: { status: CatalogCategory['status'] }): React.JSX.Element {
  const Icon = status === 'ACTIVE' ? CircleCheck : CircleMinus
  return <Icon size={17} aria-hidden="true" className={status === 'ACTIVE' ? 'text-success' : 'text-content-muted'} />
}

export default function CategoryManager({ identityKey, pageSize, canManage }: CategoryManagerProps): React.JSX.Element {
  const { t } = useTranslation('catalog')
  const list = useCategoryList(pageSize, identityKey)
  const mutation = useCatalogMutation(list.refresh)
  const [search, setSearch] = useState('')
  const [dialog, setDialog] = useState<CategoryDialogState | null>(null)
  const active = useRef(false)
  const pendingSearch = search.trim() !== (list.query.search ?? '')
  const unavailable = list.loading || pendingSearch || list.error !== null
  const record = dialog && dialog.mode !== 'create' ? list.items.find((row) => row.id === dialog.record.id) : undefined
  const stale = Boolean(dialog && dialog.mode !== 'create' && (!record || dialog.record.version !== record.version))
  const visible = dialog && (dialog.mode === 'create' ? canManage : !!record && (dialog.mode === 'view' || (canManage && !record.isSystemProtected))) ? dialog : null
  const displayedDialog = visible?.mode === 'view' && record ? { ...visible, record } : visible

  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])

  useEffect(() => {
    const value = search.trim()
    const timer = setTimeout(() => list.setQuery((old) => (old.search ?? '') === value ? old : { ...old, page: 1, search: value }), 250)
    return () => clearTimeout(timer)
  }, [search, list.setQuery])

  useEffect(() => {
    if (dialog && !visible) setDialog(null)
  }, [dialog, visible])

  function open(next: CategoryDialogState): void {
    if (mutation.saving || unavailable || (next.mode !== 'view' && !canManage)) return
    if (next.mode !== 'create' && next.mode !== 'view' && next.record.isSystemProtected) return
    mutation.clearError()
    setDialog(next)
  }

  function close(): void {
    if (!mutation.saving) setDialog(null)
  }

  async function submit(values?: CatalogCategoryCreateRequest, preview?: CatalogCategoryDeletePreview): Promise<void> {
    if (!dialog || dialog.mode === 'view' || !canManage || mutation.saving || stale || unavailable) throw new Error('CATALOG_VERSION_CONFLICT')
    try {
      if (dialog.mode === 'create' && values) await mutation.execute(() => catalogApi.categories.create(values))
      else if (dialog.mode === 'edit' && values) await mutation.execute(() => catalogApi.categories.update({ ...values, id: dialog.record.id, version: dialog.record.version }))
      else if (dialog.mode === 'status') await mutation.execute(() => catalogApi.categories.changeStatus({ id: dialog.record.id, version: dialog.record.version, status: dialog.status }))
      else if (dialog.mode === 'delete' && preview) await mutation.execute(() => catalogApi.categories.delete({ id: dialog.record.id, version: dialog.record.version, confirm: true, ...preview }))
      else throw new Error('CATALOG_INVALID_REQUEST')
      if (!active.current) return
      setDialog(null)
      toast.success(t(dialog.mode === 'delete' ? 'categoryDeleted' : dialog.mode === 'status' ? 'statusChanged' : 'saved'), { id: 'catalog-category-operation' })
    } catch (error: unknown) {
      if (active.current) {
        toast.error(t(catalogErrorKey(error)), { id: 'catalog-category-operation' })
        if (catalogErrorKey(error) === 'errors.conflict' || catalogErrorKey(error) === 'errors.categoryNotFound' || catalogErrorKey(error) === 'errors.accessDenied') list.refresh()
      }
      throw error
    }
  }

  const columns: CatalogTableColumn<CatalogCategory>[] = [
    { key: 'name', title: t('name'), render: (row) => <button type="button" disabled={unavailable || mutation.saving} onClick={() => open({ mode: 'view', record: row })} aria-label={`${t('view')}: ${row.name}`} className="flex w-full min-w-44 items-center gap-3 rounded-lg text-start focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-60">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-secondary text-content-secondary"><Folder size={20} aria-hidden="true" /></span>
      <span className="min-w-0 flex-1"><span className="flex items-center gap-2 font-semibold text-content"><span className="break-words">{row.name}</span>{row.isFeatured && <Star size={14} className="shrink-0 text-brand" aria-label={t('featured')} />}</span><span className="mt-1 flex flex-wrap gap-2 text-xs text-content-muted"><bdi>{row.code}</bdi>{row.parentCategoryId && <span>{t('legacyChildCategory')}</span>}</span></span>
    </button> },
    { key: 'products', title: t('productCount'), render: (row) => <span className="tabular-nums">{row.productCount}</span> },
    { key: 'status', title: t('status'), render: (row) => <span className="inline-flex items-center gap-2 whitespace-nowrap text-xs font-medium"><StatusIcon status={row.status} />{t(row.status === 'ARCHIVED' ? 'legacyInactiveCategory' : row.status.toLowerCase())}{row.isSystemProtected && <LockKeyhole size={14} className="text-content-muted" aria-label={t('isSystemProtected')} />}</span> },
    { key: 'actions', title: t('actions'), render: (row) => {
      const busy = unavailable || mutation.saving
      const manage = canManage && !row.isSystemProtected
      const statusLabel = row.status === 'ACTIVE' ? 'deactivate' : 'activate'
      return <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" disabled={busy} onClick={() => open({ mode: 'view', record: row })} title={t('view')} aria-label={t('view')} className={iconButton}><Eye size={16} aria-hidden="true" /></button>
        {canManage && <>
          <button type="button" disabled={busy || !manage} onClick={() => open({ mode: 'edit', record: row })} title={t(!manage ? 'protectedCannotEdit' : 'edit')} aria-label={t('edit')} className={iconButton}><Pencil size={16} aria-hidden="true" /></button>
          <button type="button" disabled={busy || !manage} onClick={() => open({ mode: 'status', record: row, status: row.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' })} title={t(statusLabel)} aria-label={t(statusLabel)} className={iconButton}><Power size={16} aria-hidden="true" /></button>
          <button type="button" disabled={busy || !manage} onClick={() => open({ mode: 'delete', record: row })} title={t(!manage ? 'protectedCannotEdit' : 'deleteCategory')} aria-label={t('deleteCategory')} className={`${iconButton} text-danger`}><Trash2 size={16} aria-hidden="true" /></button>
        </>}
      </div>
    } }
  ]

  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="flex items-center gap-2 text-lg font-bold"><FolderTree size={21} aria-hidden="true" />{t('categories')}</h2><p className="mt-1 text-xs leading-6 text-content-secondary">{t('categoriesDescription')}</p></div>{canManage && <button type="button" disabled={unavailable || mutation.saving} onClick={() => open({ mode: 'create' })} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40"><Plus size={17} aria-hidden="true" />{t('addCategory')}</button>}</div>
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-48 flex-1"><Search size={17} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-content-muted" /><input type="search" aria-label={t('search')} maxLength={100} value={search} onChange={(event) => { setSearch(event.target.value); setDialog(null) }} placeholder={t('searchPlaceholder')} className="min-h-11 w-full rounded-xl border border-line bg-surface pe-3 ps-10 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand" /></div>
      <div role="group" aria-label={t('status')} className="flex flex-wrap gap-1 rounded-xl border border-line bg-surface p-1">{statuses.map((status) => <button key={status} type="button" aria-pressed={list.query.status === status} onClick={() => { setDialog(null); list.setQuery((old) => old.status === status && (old.search ?? '') === search.trim() ? old : { ...old, status, search: search.trim(), page: 1 }) }} className={`rounded-lg px-3 py-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-brand ${list.query.status === status ? 'bg-brand-soft text-brand' : 'text-content-secondary hover:bg-surface-secondary'}`}>{t(status === 'ALL' ? 'allStatuses' : status.toLowerCase())}</button>)}</div>
      <button type="button" disabled={list.loading} onClick={list.refresh} title={t('refresh')} aria-label={t('refresh')} className={iconButton}><RefreshCw size={17} aria-hidden="true" /></button>
    </div>
    <CatalogTable title={t('categories')} items={list.items} columns={columns} getRowId={(row) => row.id} loading={list.loading} error={list.error} page={list.query.page} pageSize={list.query.pageSize} total={list.total} onPageChange={(page) => { setDialog(null); list.setQuery((old) => ({ ...old, page })) }} onRetry={list.refresh} onRowActivate={unavailable || mutation.saving ? undefined : (row) => open({ mode: 'view', record: row })} selectedRowId={record?.id} keepRowsOnRefresh />
    {displayedDialog && <CategoryDialogs key={displayedDialog.mode === 'create' ? 'create' : `${displayedDialog.mode}:${displayedDialog.record.id}`} state={displayedDialog} busy={mutation.saving} stale={stale || unavailable} onClose={close} onSubmit={submit} />}
  </div>
}
