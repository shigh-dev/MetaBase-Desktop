import { useEffect,useRef,useState } from 'react'
import { ArrowDownLeft,ArrowUpRight,CalendarDays,ChevronLeft,ChevronRight,Coins,Eye,FileSpreadsheet,Filter,History,Printer,RefreshCw,RotateCcw,Search,Users,X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PAYMENT_HISTORY_KINDS,PAYMENT_HISTORY_SORTS,PAYMENT_HISTORY_METHODS,PAYMENT_HISTORY_REPORT_LIMIT,isPaymentHistoryReport,type PaymentHistoryQuery,type PaymentHistoryParty,type PaymentHistoryRow,type PaymentHistoryKind,type PaymentHistorySort } from '../../../../../shared/contracts/payments/payment-history'
import { historyLocalDateRange } from '../../../../../shared/contracts/payments/payment-history-dates'
import { paymentError } from '../hooks/usePartySettlements'
import { paymentHistoryWorkbook,downloadHistoryWorkbook } from './paymentHistoryWorkbook'
import { usePaymentHistory,usePaymentHistoryParties } from '../hooks/usePaymentHistory'
import type { PaymentsPanelProps } from '../PaymentsWorkspace'
import { financialButton,financialInput } from './AllocationEditor'
import { openPrintPreview } from '../../printing/printing.store'
import { historyDateTime,historyDocument,historyMoney,historyPeriodDates,type HistoryPeriod } from './paymentHistoryPresentation'

type Filters={from:string;to:string;party:PaymentHistoryParty|null;search:string;direction:PaymentHistoryQuery['direction'];kind:PaymentHistoryKind|'ALL';currencyCode:string;sort:PaymentHistorySort}
const emptyFilters=():Filters=>({from:'',to:'',party:null,search:'',direction:'ALL',kind:'ALL',currencyCode:'',sort:'DATE_DESC'})
const periods:HistoryPeriod[]=['ALL','TODAY','YESTERDAY','WEEK','MONTH']
const pageSizes=[15,25,50] as const
const num=(value:number)=>value.toLocaleString()
export default function PaymentHistoryPanel({scope,revision,refresh}:PaymentsPanelProps):React.JSX.Element{
 const {t,i18n}=useTranslation('payments')
 const [draft,setDraft]=useState<Filters>(emptyFilters),[applied,setApplied]=useState<Filters>(emptyFilters)
 const [page,setPage]=useState(1),[pageSize,setPageSize]=useState<number>(25),[selectedId,setSelectedId]=useState<string|null>(null)
 const [partyOpen,setPartyOpen]=useState(false),[partySearch,setPartySearch]=useState(''),[partyTerm,setPartyTerm]=useState(''),[partyPage,setPartyPage]=useState(1),[filterError,setFilterError]=useState(false)
 const [currencies,setCurrencies]=useState<readonly string[]>([])
 const range=historyLocalDateRange(applied.from||null,applied.to||null)
 const q:PaymentHistoryQuery|null=range?{...scope,...range,partyId:applied.party?.id??null,search:applied.search.trim(),currencyCode:applied.currencyCode||null,direction:applied.direction,kind:applied.kind,sort:applied.sort,page,pageSize}:null
 const read=usePaymentHistory(q,revision)
 const parties=usePaymentHistoryParties(partyOpen?{...scope,search:partyTerm,page:partyPage,pageSize:15}:null,revision)
 const [exporting,setExporting]=useState(false),[exportError,setExportError]=useState<string|null>(null)
 const busy=useRef(false),mounted=useRef(false),generation=useRef(0)
 const reportQuery=q?{...q,page:1,pageSize:25}:null
 const reportKey=JSON.stringify([reportQuery,revision]),currentReportKey=useRef(reportKey);currentReportKey.current=reportKey
 useEffect(()=>{mounted.current=true;const off=window.api.businessEvents.subscribe(({topics})=>{if(topics.some(t=>['*','auth','permissions','license','workspace','party','parties','payments','accounting','sales','purchasing','sales-returns','purchase-returns','refunds'].includes(t)))generation.current++});return()=>{mounted.current=false;generation.current++;off()}},[])
 const data=read.data,selected=data?.items.find(row=>row.id===selectedId)??null
 const rtl=!i18n.language.startsWith('en'),Prev=rtl?ChevronRight:ChevronLeft,Next=rtl?ChevronLeft:ChevronRight
 const key=(v:string)=>'globalHistory.'+v
 useEffect(()=>{if(data)setCurrencies(data.currencyOptions)},[data])
 useEffect(()=>{if(data&&page>Math.max(1,Math.ceil(data.total/pageSize)))setPage(Math.max(1,Math.ceil(data.total/pageSize)))},[data,page,pageSize])
 useEffect(()=>{if(parties.data&&partyPage>Math.max(1,Math.ceil(parties.data.total/15)))setPartyPage(Math.max(1,Math.ceil(parties.data.total/15)))},[parties.data,partyPage])
 useEffect(()=>{const timer=setTimeout(()=>{setPartyTerm(partySearch.trim());setPartyPage(1)},300);return()=>clearTimeout(timer)},[partySearch])
 function update(patch:Partial<Filters>){setDraft(old=>({...old,...patch}));setFilterError(false)}
 function apply(value=draft){
  if(!historyLocalDateRange(value.from||null,value.to||null)){setFilterError(true);return}
  const normalized={...value,search:value.search.trim()};setDraft(normalized);setApplied(normalized);setPage(1);setSelectedId(null);setPartyOpen(false);setFilterError(false)
 }
 function reset(){const value=emptyFilters();setDraft(value);apply(value);setPartySearch('');setPartyTerm('');setPartyPage(1)}
 function preset(period:HistoryPeriod){const value={...draft,...historyPeriodDates(period)};setDraft(value);apply(value)}
 function printReceipt(row:PaymentHistoryRow){
  const locale=i18n.language.startsWith('fa')?'fa':i18n.language.startsWith('ps')?'ps':'en'
  openPrintPreview({documentType:'payments.receipt',legalEntityId:scope.legalEntityId,branchId:scope.branchId,documentId:row.id},{locale,direction:locale==='en'?'ltr':'rtl',paper:'80mm'})
 }
 const dirty=JSON.stringify(draft)!==JSON.stringify(applied)
 const reportReady=!!data&&data.total>0&&data.total<=PAYMENT_HISTORY_REPORT_LIMIT&&!dirty&&!!reportQuery&&!exporting
 function printReport(){
  if(!reportReady||!reportQuery)return
  const {fromUtc,toUtcExclusive,partyId,search,currencyCode,direction,kind,sort}=reportQuery
  const locale=i18n.language.startsWith('fa')?'fa':i18n.language.startsWith('ps')?'ps':'en'
  openPrintPreview({documentType:'payments.history',legalEntityId:scope.legalEntityId,branchId:scope.branchId,filters:{fromUtc,toUtcExclusive,partyId,search,currencyCode,direction,kind,sort}},{locale,direction:locale==='en'?'ltr':'rtl',paper:'A4'})
 }
 async function exportReport(){
  if(busy.current||!reportReady||!reportQuery)return
  const snapshot=reportQuery,expected=reportKey,epoch=generation.current
  busy.current=true;setExporting(true);setExportError(null)
  try{
   const result=await window.api.rpc.invoke<unknown>(PAYMENT_HISTORY_METHODS.REPORT,snapshot)
   if(!mounted.current)return
   if(expected!==currentReportKey.current||epoch!==generation.current){setExportError('changed');return}
   if(!isPaymentHistoryReport(result,snapshot))throw new Error('INVALID_RESPONSE')
   downloadHistoryWorkbook(paymentHistoryWorkbook(result,snapshot,k=>String(t(k))))
  }catch(e){if(mounted.current&&expected===currentReportKey.current)setExportError(paymentError(e))}
  finally{busy.current=false;if(mounted.current)setExporting(false)}
 }
 const cell='px-3 py-2 text-start align-middle whitespace-nowrap'
 const field='block min-w-0 space-y-1 text-xs text-content-secondary'
 const action=financialButton+' px-2 text-xs'
 const totalPages=Math.max(1,Math.ceil((data?.total??0)/pageSize))
 return <section className="min-w-0 mb-pro-surface space-y-2.5" aria-busy={read.loading}>
  <header className="flex flex-wrap items-center justify-between gap-2">
   <h2 className="flex items-center gap-2 font-semibold text-sm"><History size={18}/>{t(key('tab'))}</h2>
   <div className="flex flex-wrap items-center gap-1">
   <button type="button" className={financialButton} disabled={!reportReady} title={t(key('printReport'))} aria-label={t(key('printReport'))} onClick={printReport}><Printer size={16}/>{t(key('printReport'))}</button>
   <button type="button" className={financialButton} disabled={!reportReady} title={t(key('excel'))} aria-label={t(key('excel'))} onClick={()=>void exportReport()}><FileSpreadsheet size={16}/>{exporting?t('unified.loading'):t(key('excel'))}</button>
   <button type="button" className={financialButton} title={t('unified.refresh')} aria-label={t('unified.refresh')} onClick={refresh}><RefreshCw size={16}/></button></div>
  </header>
  {data&&data.total>PAYMENT_HISTORY_REPORT_LIMIT&&<p className="text-xs text-content-secondary">{t(key('reportLimit'),{count:PAYMENT_HISTORY_REPORT_LIMIT})}</p>}
  {exportError&&<p className="text-xs text-danger" role="alert">{exportError==='changed'?t(key('exportChanged')):exportError==='UNAVAILABLE'?t(key('reportUnavailable')):t('unified.errors.'+exportError)}</p>}
  <form className="rounded-app-lg border border-line bg-surface p-3 space-y-3" onSubmit={e=>{e.preventDefault();apply()}}>
   <div className="flex flex-wrap items-center gap-1">
    <CalendarDays size={18} className="text-content-secondary"/>
    {periods.map(period=>{const dates=historyPeriodDates(period);const active=draft.from===dates.from&&draft.to===dates.to;return <button key={period} type="button" aria-pressed={active} className={action+(active?' border-brand text-brand':'')} onClick={()=>preset(period)}>{t(key('periods.'+period))}</button>})}
   </div>
   <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
    <label className={field}>{t(key('from'))}<input type="date" className={financialInput} value={draft.from} max={draft.to||undefined} onChange={e=>update({from:e.target.value})}/></label>
    <label className={field}>{t(key('to'))}<input type="date" className={financialInput} value={draft.to} min={draft.from||undefined} onChange={e=>update({to:e.target.value})}/></label>
    <div className="relative min-w-0 space-y-1 text-xs">
     <span className="text-content-secondary">{t(key('party'))}</span>
     <div className="flex gap-1"><button type="button" className={financialButton+' flex-1 min-w-0 justify-start'} aria-expanded={partyOpen} onClick={()=>{setPartyOpen(v=>!v);setPartySearch('');setPartyTerm('');setPartyPage(1)}}><Users size={15}/><span className="truncate">{draft.party?.name??t(key('allParties'))}</span></button>{draft.party&&<button type="button" className={action} aria-label={t(key('allParties'))} title={t(key('allParties'))} onClick={()=>update({party:null})}><X size={15}/></button>}</div>
     {partyOpen&&<div className="absolute start-0 top-full z-20 mt-1 w-full min-w-[240px] rounded-app-md border border-line bg-surface p-2 shadow-lg space-y-2">
      <input autoFocus type="search" className={financialInput} value={partySearch} maxLength={120} onChange={e=>setPartySearch(e.target.value)} placeholder={t(key('partySearch'))} aria-label={t(key('partySearch'))} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();setPartyTerm(partySearch.trim());setPartyPage(1)}if(e.key==='Escape')setPartyOpen(false)}}/>
      <button type="button" className={action+' w-full justify-start'} onClick={()=>{update({party:null});setPartyOpen(false)}}>{t(key('allParties'))}</button>
      {parties.loading&&<p role="status">{t('unified.loading')}</p>}
      {parties.error&&<p role="alert" className="text-danger">{t('unified.errors.'+parties.error)}</p>}
      {parties.data&&<><div className="max-h-48 overflow-auto space-y-1">{parties.data.items.map(p=><button key={p.id} type="button" aria-pressed={draft.party?.id===p.id} className={financialButton+' w-full justify-start text-start'} onClick={()=>{update({party:p});setPartyOpen(false)}}><span className="truncate">{p.name}</span></button>)}{!parties.data.items.length&&<p>{t('empty')}</p>}</div><div className="flex justify-between items-center"><button type="button" className={action} disabled={partyPage<=1} aria-label={t('unified.previous')} onClick={()=>setPartyPage(v=>v-1)}><Prev size={15}/></button><span>{partyPage} / {Math.max(1,Math.ceil(parties.data.total/15))}</span><button type="button" className={action} disabled={partyPage*15>=parties.data.total} aria-label={t('unified.next')} onClick={()=>setPartyPage(v=>v+1)}><Next size={15}/></button></div></>}
     </div>}
    </div>
    <label className={field}>{t(key('search'))}<div className="flex gap-1 items-center"><Search size={16}/><input type="search" className={financialInput} value={draft.search} maxLength={120} onChange={e=>update({search:e.target.value})} placeholder={t(key('searchPlaceholder'))}/></div></label>
    <label className={field}>{t(key('direction'))}<select className={financialInput} value={draft.direction} onChange={e=>update({direction:e.target.value as Filters['direction']})}>{(['ALL','RECEIPT','DISBURSEMENT'] as const).map(v=><option key={v} value={v}>{t(key('directions.'+v))}</option>)}</select></label>
    <label className={field}>{t('unified.purpose')}<select className={financialInput} value={draft.kind} onChange={e=>update({kind:e.target.value as Filters['kind']})}><option value="ALL">{t(key('all'))}</option>{PAYMENT_HISTORY_KINDS.map(v=><option key={v} value={v}>{t(key('kinds.'+v))}</option>)}</select></label>
    <label className={field}>{t('currency')}<select className={financialInput} value={draft.currencyCode} onChange={e=>update({currencyCode:e.target.value,...(!e.target.value&&draft.sort.startsWith('AMOUNT_')?{sort:'DATE_DESC' as const}:{})})}><option value="">{t(key('allCurrencies'))}</option>{[...new Set([...currencies,...(draft.currencyCode?[draft.currencyCode]:[])])].map(c=><option key={c} value={c}>{c}</option>)}</select></label>
    <label className={field}>{t(key('sort'))}<select className={financialInput} value={draft.sort} onChange={e=>update({sort:e.target.value as PaymentHistorySort})}>{PAYMENT_HISTORY_SORTS.filter(s=>draft.currencyCode||!s.startsWith('AMOUNT_')).map(s=><option key={s} value={s}>{t(key('sorts.'+s))}</option>)}</select></label>
   </div>
   {filterError&&<p role="alert" className="text-xs text-danger">{t(key('invalidDates'))}</p>}
   <div className="flex flex-wrap gap-2 justify-end"><button type="button" className={financialButton} title={t(key('reset'))} aria-label={t(key('reset'))} onClick={reset}><RotateCcw size={16}/></button><button type="submit" className={financialButton+' bg-brand text-on-brand'}><Filter size={16}/>{t(key('apply'))}{dirty?' •':''}</button></div>
  </form>
  {read.error&&<p role="alert" className="rounded-app-md border border-line p-3 text-sm text-danger">{t('unified.errors.'+read.error)}</p>}
  {read.loading&&<p role="status" className="text-xs text-content-secondary">{t('unified.loading')}</p>}
  {data&&<>
   {data.excludedCount>0&&<p role="alert" className="rounded-app-md border border-line p-2 text-xs text-warning">{t(key('excluded'),{count:data.excludedCount})}</p>}
   <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{data.totals.map(total=><article key={total.currencyCode} className="rounded-app-lg border border-line bg-surface p-3 space-y-2">
    <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-1 font-semibold text-sm"><Coins size={16}/>{total.currencyCode}</span><span className="text-xs text-content-secondary">{num(total.count)} {t(key('records'))}</span></div>
    <div className="grid grid-cols-3 gap-2 text-xs">{([{name:'received',value:total.receivedMinor,Icon:ArrowDownLeft,color:'text-success'},{name:'paid',value:total.paidMinor,Icon:ArrowUpRight,color:'text-danger'},{name:'net',value:total.netMinor,Icon:Coins,color:'text-content'}] as const).map(({name,value,Icon,color})=><div key={name} className="min-w-0"><span className="flex items-center gap-1 text-content-secondary"><Icon size={13}/>{t(key(name))}</span><bdi className={'block break-all font-semibold text-sm '+color}>{historyMoney(value,total.minorUnits)}</bdi></div>)}</div>
   </article>)}</div>
   <div className="rounded-app-lg border border-line bg-surface overflow-hidden">
    <div className="flex items-center justify-between px-3 py-2 border-b border-line"><span className="text-sm font-semibold">{num(data.total)} {t(key('records'))}</span><label className="flex items-center gap-1 text-xs"><span>{t(key('pageSize'))}</span><select className={financialInput+' w-auto'} value={pageSize} onChange={e=>{setPageSize(Number(e.target.value));setPage(1);setSelectedId(null)}}>{pageSizes.map(n=><option key={n} value={n}>{n}</option>)}</select></label></div>
    <div className="mb-pro-table-scroll"><table className="mb-pro-table w-full text-xs"><thead className="bg-surface-secondary text-content-secondary"><tr>{['date','party','document','type','received','paid','currency','actions'].map(k=><th className={cell+' font-medium'} key={k}>{t(key(k))}</th>)}</tr></thead><tbody className="divide-y divide-line">
     {data.items.map(row=>{const received=row.direction==='RECEIPT',Icon=row.kind==='REFUND'||row.kind==='CORRECTION'?RotateCcw:received?ArrowDownLeft:ArrowUpRight;return <tr key={row.id} className={'hover:bg-surface-secondary '+(selectedId===row.id?'bg-surface-secondary':'')}>
      <td className={cell}><bdi>{historyDateTime(row.date,i18n.language)}</bdi></td><td className={cell}><span className="block max-w-48 truncate font-semibold" title={row.partyName}>{row.partyName}</span><span className="text-content-secondary">{t(key('accountTypes.'+row.accountType))}</span></td>
      <td className={cell}><bdi className="block max-w-40 truncate" title={historyDocument(row)}>{historyDocument(row)}</bdi></td><td className={cell}><span className="flex items-center gap-1"><Icon size={15} className={received?'text-success':'text-danger'}/>{t(key('kinds.'+row.kind))}</span>{row.reversed&&<span className="text-warning">{t('unified.reversed')}</span>}</td>
      <td className={cell+' font-medium text-success'}><bdi>{received?historyMoney(row.amountMinor,row.minorUnits):'—'}</bdi></td><td className={cell+' font-medium text-danger'}><bdi>{!received?historyMoney(row.amountMinor,row.minorUnits):'—'}</bdi></td><td className={cell}><bdi>{row.currencyCode}</bdi></td>
      <td className={cell}><div className="flex items-center gap-1"><button type="button" className={action} aria-label={t(key('details'))} title={t(key('details'))} onClick={()=>setSelectedId(id=>id===row.id?null:row.id)}><Eye size={15}/></button><button type="button" className={action} aria-label={t('unified.print')} title={t('unified.print')} onClick={()=>printReceipt(row)}><Printer size={15}/></button></div></td>
     </tr>})}
    </tbody></table>{!data.items.length&&<p className="p-4 text-sm text-center text-content-secondary">{t('empty')}</p>}</div>
    <div className="flex justify-between items-center border-t border-line p-2 text-xs"><span>{page} / {totalPages}</span><div className="flex gap-1"><button type="button" className={action} aria-label={t('unified.previous')} disabled={page<=1} onClick={()=>{setPage(v=>v-1);setSelectedId(null)}}><Prev size={16}/></button><button type="button" className={action} aria-label={t('unified.next')} disabled={page>=totalPages} onClick={()=>{setPage(v=>v+1);setSelectedId(null)}}><Next size={16}/></button></div></div>
   </div>
   {selected&&<section className="rounded-app-lg border border-line bg-surface p-3 space-y-3">
    <header className="flex justify-between items-center"><h3 className="font-semibold text-sm">{selected.partyName} · {t(key('details'))}</h3><button type="button" className={action} aria-label={t('unified.close')} onClick={()=>setSelectedId(null)}><X size={16}/></button></header>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{[{label:t(key('date')),value:historyDateTime(selected.date,i18n.language)},{label:t(key('document')),value:historyDocument(selected)},{label:t(key('direction')),value:t(key('directions.'+selected.direction))},{label:t('unified.amount'),value:historyMoney(selected.amountMinor,selected.minorUnits)+' '+selected.currencyCode},{label:t('unified.before'),value:selected.beforeMinor===null?'—':historyMoney(selected.beforeMinor,selected.minorUnits)},{label:t('unified.after'),value:selected.afterMinor===null?'—':historyMoney(selected.afterMinor,selected.minorUnits)},{label:t(key('operator')),value:selected.operator??'—'},{label:t(key('method')),value:selected.methodName??'—'}].map(f=><div key={f.label} className="rounded-app-md bg-surface-secondary p-2"><span className="block text-xs text-content-secondary">{f.label}</span><bdi className="block text-sm break-words">{f.value}</bdi></div>)}</div>
    {selected.description&&<p className="text-sm break-words">{selected.description}</p>}
   </section>}
  </>}
 </section>
}
