// src/renderer/src/features/warehouses/components/WarehouseListIdentity.tsx
import {Warehouse,Star,LockKeyhole} from 'lucide-react'
import {useTranslation} from 'react-i18next'
export default function WarehouseListIdentity({row}:{row:{name:string;code:string;isDefault?:boolean;isSystemProtected?:boolean}}):React.JSX.Element {
 const {t}=useTranslation('warehouses')
 return <><span className="flex size-8 shrink-0 items-center justify-center rounded-app-md border border-line bg-surface text-content-secondary"><Warehouse size={16} aria-hidden="true" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="mb-pro-text text-sm font-semibold" title={row.name}>{row.name}</span>
                      {row.isDefault && <span title={t('ui.defaultWarehouse')}><Star size={14} className="shrink-0 text-brand" aria-label={t('ui.defaultWarehouse')} /></span>}
                      {row.isSystemProtected && <span title={t('ui.protected')}><LockKeyhole size={14} className="shrink-0 text-content-muted" aria-label={t('ui.protected')} /></span>}
                    </span>
                    <bdi className="block truncate text-xs text-content-muted">{row.code}</bdi>
                  </span></>
}
