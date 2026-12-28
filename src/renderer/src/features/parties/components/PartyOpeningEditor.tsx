import { formatDisplayScaled } from '../../../lib/number-format'
import { useEffect,useMemo,useState } from 'react'
import { ArrowDownLeft,ArrowUpRight,BookOpen,Plus,Trash2,RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PARTY_OPENING_METHODS,isPartyOpeningBatch,partyOpeningFx,type PartyOpeningBatch,type PartyOpeningScope,type PartyOpeningType } from '../../../../../shared/contracts/party-opening'
import { isOpeningCurrencyConfig,type OpeningCurrencyConfig } from '../../../../../shared/contracts/inventory-opening-fx'
import { parseLocalizedMoney } from '../../../../../shared/contracts/money-input'
import { partiesErrorKey } from '../hooks/useParties'

type Draft={id:string;accountType:PartyOpeningType;currencyCode:string;amount:string;paperDate:string;paperReference:string;description:string}
const blank=(currencyCode=''):Draft=>({id:crypto.randomUUID(),accountType:'RECEIVABLE',currencyCode,amount:'',paperDate:'',paperReference:'',description:''})
const field='min-h-10 w-full min-w-0 rounded-app-md border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const label='block min-w-0 space-y-1 text-xs font-medium text-content-secondary'
export default function PartyOpeningEditor({scope,disabled=false,onChange}:{scope:PartyOpeningScope;disabled?:boolean;onChange:(value:PartyOpeningBatch|null)=>void}):React.JSX.Element{
  const {t}=useTranslation('parties')
  const [config,setConfig]=useState<OpeningCurrencyConfig|null>(null)
  const [rows,setRows]=useState<Draft[]>(()=>[blank()])
  const [operationId]=useState(()=>crypto.randomUUID())
  const [error,setError]=useState<string|null>(null)
  const [revision,setRevision]=useState(0)
  useEffect(()=>{
    let active=true;setConfig(null);setError(null)
    window.api.rpc.invoke<unknown>(PARTY_OPENING_METHODS.OPTIONS,scope).then(value=>{
      if(!active)return
      if(!isOpeningCurrencyConfig(value))throw new Error('INVALID_REQUEST')
      setConfig(value)
      setRows(current=>current.map(r=>r.currencyCode?r:{...r,currencyCode:value.baseCurrencyCode}))
    }).catch(e=>{if(active)setError(partiesErrorKey(e))})
    return()=>{active=false}
  },[scope.legalEntityId,scope.branchId,revision])
  const value=useMemo(()=>{
    if(!config)return null
    const lines=rows.map(row=>{
      const currency=config.currencies.find(c=>c.code===row.currencyCode)
      return {accountType:row.accountType,currencyCode:row.currencyCode,amountMinor:currency?parseLocalizedMoney(row.amount,currency.minorUnits)??'':'',rate:currency?.rate??'',paperDate:row.paperDate,paperReference:row.paperReference.trim(),description:row.description.trim()}
    })
    const batch={legalEntityId:scope.legalEntityId,branchId:scope.branchId,operationId,lines}
    const base=config.currencies.find(c=>c.code===config.baseCurrencyCode)
    return base&&isPartyOpeningBatch(batch)&&lines.every(l=>{const c=config.currencies.find(c=>c.code===l.currencyCode);return !!c&&!!partyOpeningFx(l.amountMinor,l.rate,c.minorUnits,base.minorUnits)})?batch:null
  },[rows,config,operationId,scope.legalEntityId,scope.branchId])
  useEffect(()=>onChange(value),[value,onChange])
  function change(id:string,changes:Partial<Draft>){setRows(values=>values.map(row=>row.id===id?{...row,...changes}:row))}
  return <section className="space-y-3 rounded-app-lg border border-line bg-surface p-3" aria-label={t('opening.title')}>
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><BookOpen size={18} aria-hidden/>{t('opening.title')}</h3>
      <div className="flex gap-2"><button type="button" title={t('actions.refresh')} aria-label={t('actions.refresh')} disabled={disabled} className="min-h-9 rounded-app-md border border-line px-2" onClick={()=>setRevision(v=>v+1)}><RefreshCw size={16}/></button><button type="button" disabled={disabled||!config||rows.length>=50} className="inline-flex min-h-9 items-center gap-2 rounded-app-md border border-line px-3 text-xs font-medium disabled:opacity-50" onClick={()=>setRows(v=>[...v,blank(config?.baseCurrencyCode)])}><Plus size={16} aria-hidden/>{t('opening.add')}</button></div>
    </header>
    {error?<div role="alert" className="flex items-center gap-2 text-sm text-danger">{t(error)}<button type="button" title={t('actions.refresh')} aria-label={t('actions.refresh')} onClick={()=>setRevision(v=>v+1)} className="min-h-9 px-2"><RefreshCw size={16}/></button></div>:!config?<p role="status" className="text-xs text-content-secondary">{t('messages.loading')}</p>:null}
    {config&&rows.map((row,index)=>{
      const c=config.currencies.find(x=>x.code===row.currencyCode),base=config.currencies.find(x=>x.code===config.baseCurrencyCode)
      const minor=c?parseLocalizedMoney(row.amount,c.minorUnits):null
      const fx=minor&&c?.rate&&base?partyOpeningFx(minor,c.rate,c.minorUnits,base.minorUnits):null
      return <fieldset disabled={disabled} key={row.id} className="space-y-2 rounded-app-md border border-line p-3">
        <div className="flex flex-wrap items-center gap-2">
          {(['RECEIVABLE','PAYABLE'] as const).map(kind=>{
            const Icon=kind==='RECEIVABLE'?ArrowDownLeft:ArrowUpRight
            return <button key={kind} type="button" aria-pressed={row.accountType===kind} onClick={()=>change(row.id,{accountType:kind})} className={'inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-app-md border px-2 text-xs font-semibold '+(row.accountType===kind?'border-brand bg-brand-soft text-brand':'border-line text-content-secondary')}><Icon size={16} aria-hidden/>{t('opening.'+kind)}</button>
          })}
          <button type="button" disabled={rows.length===1||disabled} title={t('opening.remove')} aria-label={t('opening.remove')} onClick={()=>setRows(v=>v.filter((_,i)=>i!==index))} className="flex size-10 items-center justify-center rounded-app-md border border-line text-danger disabled:opacity-40"><Trash2 size={16}/></button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <label className={label}>{t('opening.currency')}<select className={field} value={row.currencyCode} onChange={e=>change(row.id,{currencyCode:e.target.value,amount:''})}>{!config.currencies.some(currency=>currency.code===row.currencyCode)&&row.currencyCode&&<option value={row.currencyCode} disabled>{row.currencyCode} — {t('opening.noRate')}</option>}{config.currencies.map(currency=><option key={currency.code} value={currency.code} disabled={!currency.rate}>{currency.code}{!currency.rate?' — '+t('opening.noRate'):''}</option>)}</select></label>
          <label className={label}>{t('opening.amount')}<input className={field} inputMode="decimal" dir="ltr" maxLength={48} value={row.amount} onChange={e=>change(row.id,{amount:e.target.value})} placeholder="0" /></label>
          <label className={label}>{t('opening.paperDate')}<input className={field} type="date" dir="ltr" value={row.paperDate} onChange={e=>change(row.id,{paperDate:e.target.value})}/></label>
          <label className={label}>{t('opening.reference')}<input className={field} maxLength={120} value={row.paperReference} onChange={e=>change(row.id,{paperReference:e.target.value})}/></label>
        </div>
        <label className={label}>{t('opening.description')}<input className={field} maxLength={1000} value={row.description} onChange={e=>change(row.id,{description:e.target.value})}/></label>
        {fx&&c&&base&&c.code!==base.code&&<p className="text-xs text-content-secondary"><bdi dir="ltr">1 {c.code} = {c.rate} {base.code} · {formatDisplayScaled(fx.baseAmountMinor.toString(),base.minorUnits)} {base.code}</bdi></p>}
      </fieldset>
    })}
    {config&&!value&&<p role="status" className="text-xs text-content-secondary">{t('opening.required')}</p>}
  </section>
}
