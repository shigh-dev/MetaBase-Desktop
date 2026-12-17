// src/renderer/src/features/catalog/components/CategoryPresentation.tsx
import { CircleCheck, CircleMinus, Folder, LockKeyhole, Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { CatalogCategory } from '../../../../../shared/contracts/catalog'

export type CategoryPresentationRow = Pick<CatalogCategory,'name'|'code'|'status'|'parentCategoryId'> & Partial<Pick<CatalogCategory,'isFeatured'|'isSystemProtected'>>
function StatusIcon({ status }: { status: CatalogCategory['status'] }): React.JSX.Element {
  const Icon = status === 'ACTIVE' ? CircleCheck : CircleMinus
  return <Icon size={17} aria-hidden="true" className={status === 'ACTIVE' ? 'text-success' : 'text-content-muted'} />
}

export function CategoryName({row,onOpen,disabled=false}:{row:CategoryPresentationRow;onOpen:()=>void;disabled?:boolean}):React.JSX.Element {
 const {t}=useTranslation('catalog')
 return <button type="button" disabled={disabled} onClick={onOpen} aria-label={`${t('view')}: ${row.name}`} className="flex w-full min-w-44 items-center gap-3 rounded-app-sm text-start focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-60">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-app-md bg-surface-secondary text-content-secondary"><Folder size={20} aria-hidden="true" /></span>
      <span className="min-w-0 flex-1"><span className="flex items-center gap-2 font-semibold text-content"><span className="break-words">{row.name}</span>{row.isFeatured && <Star size={14} className="shrink-0 text-brand" aria-label={t('featured')} />}</span><span className="mt-1 flex flex-wrap gap-2 text-xs text-content-muted"><bdi>{row.code}</bdi>{row.parentCategoryId && <span>{t('legacyChildCategory')}</span>}</span></span>
    </button>
}
export function CategoryStatus({row}:{row:CategoryPresentationRow}):React.JSX.Element {
 const {t}=useTranslation('catalog')
 return <span className="inline-flex items-center gap-2 whitespace-nowrap text-xs font-medium"><StatusIcon status={row.status} />{t(row.status === 'ARCHIVED' ? 'legacyInactiveCategory' : row.status.toLowerCase())}{row.isSystemProtected && <LockKeyhole size={14} className="text-content-muted" aria-label={t('isSystemProtected')} />}</span>
}
