import { useRef,useState } from 'react'
import { BookOpen,Plus,RefreshCw,RotateCcw,Save,X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PARTY_OPENING_METHODS,type PartyOpeningBatch,type PartyOpeningRecord,type PartyOpeningScope } from '../../../../../shared/contracts/party-opening'
import { formatExactMoney } from '../../../../../shared/contracts/money-input'
import type { PartyRecord } from '../../../../../shared/contracts/parties'
import PartyOpeningEditor from './PartyOpeningEditor'
import PartyAccountSummary from './PartyAccountSummary'
import PartyStatementPanel from './PartyStatementPanel'
import PartyDocumentHistory from './PartyDocumentHistory'
import { usePartyFinancialAccount } from '../hooks/usePartyFinancialAccount'
import { partiesErrorKey } from '../hooks/useParties'
const btn='inline-flex min-h-9 items-center justify-center gap-2 rounded-app-md border border-line px-3 text-xs font-medium hover:bg-surface-secondary disabled:opacity-50'
const money=(v:string,scale:number,code:string)=>`${formatExactMoney(v,scale)??'—'} ${code}`
export default function PartyFinancialPanel({party,scope,canWrite}:{party:PartyRecord;scope:PartyOpeningScope;canWrite:boolean}):React.JSX.Element{
 const {t}=useTranslation('parties')
 const [page,setPage]=useState(1),[selected,setSelected]=useState<string|null>(null),[error,setError]=useState<string|null>(null)
 const [tab,setTab]=useState<'statement'|'documents'>('statement')
 const identity=JSON.stringify([party.tenantId,party.id,scope.legalEntityId,scope.branchId])
 const {data:result,loading,error:readError,refresh}=usePartyFinancialAccount({...scope,partyId:party.id,page,pageSize:20},identity)
 const selectedAccount=result?.accounts.find(a=>a.id===selected)??result?.accounts[0]
 const [adding,setAdding]=useState(false),[batch,setBatch]=useState<PartyOpeningBatch|null>(null),[busy,setBusy]=useState(false)
 const [correction,setCorrection]=useState<{row:PartyOpeningRecord;reason:string;operationId:string}|null>(null)
 const lock=useRef(false)
 async function commit(reverse=false){
  if(lock.current||!canWrite||(reverse?!correction?.reason.trim():!batch))return
  lock.current=true;setBusy(true);setError(null)
  try{
   if(reverse&&correction){
     await window.api.rpc.invoke(PARTY_OPENING_METHODS.REVERSE,{...scope,partyId:party.id,openingId:correction.row.id,reason:correction.reason.trim(),operationId:correction.operationId})
     setCorrection(null)
   }else if(batch){
     await window.api.rpc.invoke(PARTY_OPENING_METHODS.POST,{...batch,partyId:party.id,partyVersion:party.version})
     setAdding(false);setBatch(null)
   }
   setPage(1);refresh()
  }catch(e){setError(partiesErrorKey(e))}
  finally{lock.current=false;setBusy(false)}
 }
 return <section className="space-y-3 rounded-app-lg border border-line bg-surface p-3">
  <header className="flex flex-wrap items-center justify-between gap-2">
   <h3 className="flex items-center gap-2 text-sm font-semibold"><BookOpen size={18} aria-hidden/>{t('opening.financial')}</h3>
   <div className="flex gap-2">
    {canWrite&&<button type="button" className={btn} disabled={busy||adding||!!correction} onClick={()=>{setAdding(true);setBatch(null)}}><Plus size={15}/>{t('opening.title')}</button>}
    <button type="button" className={btn} aria-label={t('actions.refresh')} title={t('actions.refresh')} disabled={busy} onClick={()=>refresh()}><RefreshCw size={15}/></button>
   </div>
  </header>
  {(error||readError)&&<p role="alert" className="text-sm text-danger">{t(error??readError??'errors.INTERNAL_ERROR')}</p>}
  {adding&&<><PartyOpeningEditor scope={scope} onChange={setBatch} disabled={busy}/><div className="flex justify-end gap-2"><button type="button" className={btn} onClick={()=>{setAdding(false);setBatch(null)}} disabled={busy}><X size={15}/>{t('actions.cancel')}</button><button type="button" className={btn+' bg-brand text-on-brand'} disabled={!batch||busy} onClick={()=>void commit()}><Save size={15}/>{t('actions.save')}</button></div></>}
  {loading&&<p role="status" className="text-xs text-content-secondary">{t('messages.loading')}</p>}
  {result&&<>
    <PartyAccountSummary accounts={result.accounts} selected={selectedAccount?.id??null} onSelect={id=>{setSelected(id);setTab('statement')}}/>
    {result.accounts.length===0&&<p className="text-sm text-content-secondary">{t('opening.empty')}</p>}
    <div className="flex flex-wrap gap-1" role="group" aria-label={t('opening.financial')}>
      <button type="button" className={btn} aria-pressed={tab==='statement'} onClick={()=>setTab('statement')}><BookOpen size={14}/>{t('opening.statement')}</button>
      <button type="button" className={btn} aria-pressed={tab==='documents'} onClick={()=>setTab('documents')}>{t('opening.documents')}</button>
    </div>
    {tab==='statement'&&selectedAccount&&<PartyStatementPanel key={selectedAccount.id} scope={scope} partyId={party.id} account={selectedAccount} identity={identity}/>}
    {tab==='documents'&&<PartyDocumentHistory scope={scope} result={result} canWrite={canWrite} disabled={busy||adding||!!correction} onPage={setPage} onCorrect={row=>setCorrection({row,reason:'',operationId:crypto.randomUUID()})}/>}
  </>}
  {correction&&<section className="space-y-2 rounded-app-md border border-danger/30 p-3"><h4 className="text-sm font-semibold">{t('opening.correct')}</h4><p className="text-sm"><bdi>{money(correction.row.amountMinor,correction.row.currencyMinorUnits,correction.row.currencyCode)}</bdi> · {correction.row.paperReference}</p><label className="block text-xs">{t('opening.reason')}<input className="mt-1 min-h-10 w-full rounded-app-md border border-line bg-surface px-3" maxLength={1000} value={correction.reason} onChange={e=>setCorrection(v=>v?{...v,reason:e.target.value}:v)}/></label><div className="flex justify-end gap-2"><button type="button" className={btn} disabled={busy} onClick={()=>setCorrection(null)}><X size={15}/>{t('actions.cancel')}</button><button type="button" className={btn+' text-danger'} disabled={busy||!correction.reason.trim()} onClick={()=>void commit(true)}><RotateCcw size={15}/>{t('opening.confirmCorrection')}</button></div></section>}
 </section>
}
