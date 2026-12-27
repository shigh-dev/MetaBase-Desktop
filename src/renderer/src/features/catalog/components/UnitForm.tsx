import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Save, X } from 'lucide-react'
import { isCatalogUnitCreateRequest, type CatalogUnit, type CatalogUnitValues } from '../../../../../shared/contracts/catalog'

const dimensions = ['COUNT','MASS','LENGTH','AREA','VOLUME','TIME','OTHER'] as const
const field = 'min-h-10 w-full rounded-app-md border border-line bg-field px-3 text-sm text-content'
export default function UnitForm({unit, saving, onSave, onCancel}: {unit:CatalogUnit|null; saving:boolean; onSave:(values:CatalogUnitValues)=>Promise<void>; onCancel:()=>void}):React.JSX.Element {
 const {t}=useTranslation('catalog')
 const [values,setValues]=useState<CatalogUnitValues>(()=>unit?{code:unit.code,name:unit.name,pluralName:unit.pluralName,shortName:unit.shortName,symbol:unit.symbol,description:unit.description,dimension:unit.dimension,system:'CUSTOM',allowsFractionalQuantity:unit.allowsFractionalQuantity,quantityScale:unit.quantityScale,sortOrder:unit.sortOrder}:{code:'',name:'',pluralName:null,shortName:null,symbol:null,description:null,dimension:'COUNT',system:'CUSTOM',allowsFractionalQuantity:false,quantityScale:0,sortOrder:0})
 const [invalid,setInvalid]=useState(false)
 function change<K extends keyof CatalogUnitValues>(key:K,value:CatalogUnitValues[K]){setValues(v=>({...v,[key]:value}));setInvalid(false)}
 return <form className="space-y-3 rounded-app-lg border border-line bg-surface p-4" onSubmit={event=>{event.preventDefault();const clean={...values,code:values.code.trim().toUpperCase(),name:values.name.trim(),symbol:values.symbol?.trim()||null};if(!isCatalogUnitCreateRequest(clean)){setInvalid(true);return}void onSave(clean).catch(()=>{})}}>
 <fieldset disabled={saving} className="grid gap-3 sm:grid-cols-2">
 <label>{t('name')}<input required className={field} maxLength={160} value={values.name} onChange={e=>change('name',e.target.value)}/></label>
 <label>{t('code')}<input required dir="ltr" className={field} maxLength={40} value={values.code} onChange={e=>change('code',e.target.value)}/></label>
 <label>{t('mc12Symbol')}<input className={field} maxLength={16} value={values.symbol??''} onChange={e=>change('symbol',e.target.value||null)}/></label>
 <label>{t('dimension')}<select className={field} value={values.dimension} onChange={e=>{const d=dimensions.find(v=>v===e.target.value);if(d)change('dimension',d)}}>{dimensions.map(d=><option key={d} value={d}>{t(d.toLowerCase())}</option>)}</select></label>
 <label className="flex items-center gap-2"><input type="checkbox" checked={values.allowsFractionalQuantity} onChange={e=>setValues(v=>({...v,allowsFractionalQuantity:e.target.checked,quantityScale:e.target.checked?Math.max(1,v.quantityScale):0}))}/>{t('mc12Fraction')}</label>
 {values.allowsFractionalQuantity&&<label>{t('mc12Scale')}<select className={field} value={values.quantityScale} onChange={e=>change('quantityScale',Number(e.target.value))}>{[1,2,3,4,5,6].map(n=><option key={n}>{n}</option>)}</select></label>}
 </fieldset>
 {invalid&&<p role="alert" className="text-danger text-xs">{t('errors.invalidRequest')}</p>}
 <div className="flex justify-end gap-2"><button type="button" disabled={saving} onClick={onCancel} className="rounded-app-md border border-line p-2" title={t('mc12Cancel')} aria-label={t('mc12Cancel')}><X size={18}/></button><button type="submit" disabled={saving} className="flex items-center gap-2 rounded-app-md bg-brand px-4 py-2 text-on-brand"><Save size={18}/>{t('mc12Save')}</button></div>
 </form>
}
