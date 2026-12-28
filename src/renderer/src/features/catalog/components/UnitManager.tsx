import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Eye, EyeOff, Pencil, Plus, Trash2, Ruler, RotateCcw } from 'lucide-react'
import { CATALOG_METHODS, type CatalogUnit, type CatalogUnitListRequest, type CatalogUnitValues } from '../../../../../shared/contracts/catalog'
import { catalogApi, useCatalogList, useCatalogMutation } from '../hooks/useCatalog'
import CatalogTable, { type CatalogTableColumn } from './CatalogTable'
import UnitForm from './UnitForm'

interface UnitManagerProps { identityKey:string; pageSize:number; canManage:boolean }
const button='inline-flex items-center justify-center rounded-app-md border border-line p-2 hover:bg-surface-hover disabled:opacity-50'
export default function UnitManager({identityKey,pageSize,canManage}:UnitManagerProps):React.JSX.Element {
 const {t}=useTranslation('catalog')
 const list=useCatalogList<CatalogUnit,CatalogUnitListRequest>(CATALOG_METHODS.UNITS_LIST,{page:1,pageSize,status:'ALL',includeHidden:true},identityKey)
 const mutation=useCatalogMutation(list.refresh)
 const [editing,setEditing]=useState<CatalogUnit|null|undefined>(undefined)
 async function save(values:CatalogUnitValues){await mutation.execute(()=>editing?catalogApi.units.update({...values,id:editing.id,version:editing.version}):catalogApi.units.create(values));setEditing(undefined)}
 const run=(operation:()=>Promise<unknown>)=>{void mutation.execute(operation).catch(()=>{})}
 const columns:CatalogTableColumn<CatalogUnit>[]=[
 {key:'name',title:t('name'),render:u=><span>{u.name}{u.symbol&&<span className="ms-2 text-xs text-content-muted">{u.symbol}</span>}</span>},
 {key:'code',title:t('code'),render:u=><span dir="ltr">{u.code}</span>},
 {key:'dimension',title:t('dimension'),render:u=>t(u.dimension.toLowerCase())},
 {key:'status',title:t('status'),render:u=>u.hidden?t('mc12Hidden'):t(u.status.toLowerCase())},
 ...(canManage?[{key:'actions',title:t('actions'),render:(u:CatalogUnit)=><div className="flex items-center gap-1">
 {u.isReadOnly?(u.tenantId===null&&u.isSystemProtected&&u.isStandard?<button className={button} type="button" disabled={mutation.saving} aria-label={t(u.hidden?'mc12Show':'mc12Hide')} title={t(u.hidden?'mc12Show':'mc12Hide')} onClick={()=>run(()=>catalogApi.units.visibility({id:u.id,hidden:!u.hidden,version:u.visibilityVersion??0}))}>{u.hidden?<Eye size={16}/>:<EyeOff size={16}/>}</button>:null):<>
 {u.status==='ACTIVE'&&<button className={button} type="button" disabled={mutation.saving} aria-label={t('mc12Edit')} title={t('mc12Edit')} onClick={()=>{mutation.clearError();setEditing(u)}}><Pencil size={16}/></button>}
 {u.status!=='ACTIVE'&&<button className={button} type="button" disabled={mutation.saving} title={t('mc12Show')} aria-label={t('mc12Show')} onClick={()=>run(()=>catalogApi.units.changeStatus({id:u.id,version:u.version,status:'ACTIVE'}))}><RotateCcw size={16}/></button>}
 <button className={button} type="button" disabled={mutation.saving} title={t('mc12Delete')} aria-label={t('mc12Delete')} onClick={()=>{if(window.confirm(t('mc12ConfirmDelete')))run(()=>catalogApi.units.delete({id:u.id,version:u.version,confirm:true}))}}><Trash2 size={16}/></button></>}
 </div>}]:[])]
 return <section className="mb-pro-surface space-y-2.5"><header className="flex items-center justify-between gap-3"><h2 className="flex items-center gap-2 text-lg font-bold"><Ruler size={20}/>{t('units')}</h2>{canManage&&<button type="button" className={button} disabled={mutation.saving} onClick={()=>{mutation.clearError();setEditing(null)}}><Plus size={18}/>{t('mc12Add')}</button>}</header>
 <input className="min-h-9 w-full rounded-app-md border border-line bg-field px-3 text-sm" type="search" aria-label={t('search')} placeholder={t('searchPlaceholder')} value={list.query.search??''} onChange={e=>list.setQuery(q=>({...q,page:1,search:e.target.value}))}/>
 {editing!==undefined&&canManage&&<UnitForm key={editing?.id??'new'} unit={editing} saving={mutation.saving} onSave={save} onCancel={()=>setEditing(undefined)}/>}
 {mutation.error&&<p role="alert" className="text-sm text-danger">{t(mutation.error)}</p>}
 <CatalogTable title={t('units')} items={list.items} columns={columns} getRowId={u=>u.id} loading={list.loading} error={list.error} page={list.query.page} pageSize={list.query.pageSize} total={list.total} onPageChange={page=>list.setQuery(q=>({...q,page}))} onRetry={list.refresh} emptyDescription={t('standardUnitsEmptyDescription')}/>
 </section>
}
