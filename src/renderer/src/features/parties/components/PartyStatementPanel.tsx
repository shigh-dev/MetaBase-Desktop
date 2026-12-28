import PrintButton from "../../printing/components/PrintButton"
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft,ChevronRight,RefreshCw,ReceiptText } from 'lucide-react'
import type { PartyOpeningScope,PartyFinancialAccountSummary } from '../../../../../shared/contracts/party-opening'
import { usePartyStatement } from '../hooks/usePartyFinancialAccount'
import { partyMoney } from './PartyAccountSummary'
const btn='inline-flex size-8 items-center justify-center rounded-app-sm border border-line hover:bg-surface-secondary disabled:opacity-50'
export default function PartyStatementPanel({scope,partyId,account,identity}:{scope:PartyOpeningScope;partyId:string;account:PartyFinancialAccountSummary;identity:string}):React.JSX.Element{
 const {t,i18n}=useTranslation('parties'),[page,setPage]=useState(1)
 const {data,error,loading,refresh}=usePartyStatement({...scope,partyId,accountId:account.id,page,pageSize:20},identity)
 const rtl=!i18n.language.startsWith('en'),Prev=rtl?ChevronRight:ChevronLeft,Next=rtl?ChevronLeft:ChevronRight
 const money=(v:string)=>partyMoney(v,account.currencyMinorUnits,account.currencyCode)
 return <section className="rounded-app-md border border-line overflow-hidden" aria-busy={loading}>
 <header className="flex items-center justify-between gap-2 p-2 border-b border-line"><h4 className="flex items-center gap-2 text-xs font-semibold"><ReceiptText size={16}/>{t('opening.statement')} · {t('opening.'+account.accountType)} · {account.currencyCode}</h4><PrintButton source={{...scope,documentType:"parties.statement",filters:{partyId,accountId:account.id,page:String(page)}}} disabled={loading||!data}/><button type="button" title={t('actions.refresh')} aria-label={t('actions.refresh')} className={btn} onClick={refresh}><RefreshCw size={14}/></button></header>
 {error&&<p role="alert" className="p-2 text-xs text-danger">{t(error)}</p>}
 {loading&&<p role="status" className="p-2 text-xs">{t('messages.loading')}</p>}
 {data&&<><div className="mb-pro-table-scroll"><table className="mb-pro-table w-full text-start text-xs"><thead className="border-b border-line text-content-secondary"><tr>{['date','document','debit','credit','balance'].map(k=><th key={k} className="p-2 text-start whitespace-nowrap">{t('opening.'+k)}</th>)}</tr></thead><tbody>{data.items.map(row=><tr key={row.id} className="border-b border-line"><td className="p-2 whitespace-nowrap"><bdi>{new Intl.DateTimeFormat(i18n.language,{dateStyle:'short'}).format(new Date(row.accountingDate))}</bdi></td><td className="p-2"><span className="block">{t('opening.sources.'+row.sourceType,{defaultValue:row.sourceType})}</span><bdi className="block max-w-44 break-all text-content-secondary" title={row.journalId}>{row.documentNumber??row.journalId}</bdi>{row.status==='REVERSED'&&<span className="text-warning">{t('opening.corrected')}</span>}</td><td className="p-2 whitespace-nowrap"><bdi>{money(row.debitMinor)}</bdi></td><td className="p-2 whitespace-nowrap"><bdi>{money(row.creditMinor)}</bdi></td><td className="p-2 whitespace-nowrap font-semibold"><bdi>{money(row.balanceAfterMinor)}</bdi></td></tr>)}</tbody></table></div>
 {!data.items.length&&<p className="p-3 text-xs text-content-secondary">{t('opening.empty')}</p>}
 {data.total>data.pageSize&&<div className="flex items-center justify-between p-2"><bdi className="text-xs">{page} / {Math.max(1,Math.ceil(data.total/data.pageSize))}</bdi><div className="flex gap-1"><button type="button" className={btn} aria-label={t('actions.previous')} disabled={page===1} onClick={()=>setPage(v=>v-1)}><Prev size={15}/></button><button type="button" className={btn} aria-label={t('actions.next')} disabled={page*data.pageSize>=data.total} onClick={()=>setPage(v=>v+1)}><Next size={15}/></button></div></div>}</>}
 </section>
}
