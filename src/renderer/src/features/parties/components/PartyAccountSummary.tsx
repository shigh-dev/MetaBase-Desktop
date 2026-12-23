import { ArrowDownLeft,ArrowUpRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatExactMoney } from '../../../../../shared/contracts/money-input'
import type { PartyFinancialAccountSummary } from '../../../../../shared/contracts/party-opening'
export const partyMoney=(value:string,scale:number,currency:string)=>`${formatExactMoney(value,scale)??'—'} ${currency}`
export default function PartyAccountSummary({accounts,selected,onSelect}:{accounts:readonly PartyFinancialAccountSummary[];selected:string|null;onSelect:(id:string)=>void}):React.JSX.Element{
 const {t}=useTranslation('parties')
 return <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
 {accounts.map(a=>{const Icon=a.accountType==='RECEIVABLE'?ArrowDownLeft:ArrowUpRight;return <button type="button" aria-pressed={selected===a.id} onClick={()=>onSelect(a.id)} key={a.id} className={'min-w-0 rounded-app-md border p-3 text-start space-y-1 focus-visible:outline-2 focus-visible:outline-brand '+(selected===a.id?'border-brand bg-brand/5':'border-line hover:bg-surface-secondary')}>
 <span className="flex items-center gap-2 text-xs font-semibold text-content-secondary"><Icon size={16} aria-hidden/>{t('opening.'+a.accountType)} · {a.currencyCode}</span>
 <bdi className={'block break-all text-lg font-semibold '+(BigInt(a.balanceMinor)<0n?'text-warning':'text-content')}>{partyMoney(a.balanceMinor,a.currencyMinorUnits,a.currencyCode)}</bdi>
 <span className="block text-xs text-content-secondary">{t('opening.title')}: <bdi>{partyMoney(a.openingMinor,a.currencyMinorUnits,a.currencyCode)}</bdi></span>
 </button>})}
 </div>
}
export function PartyCompactBalances({accounts}:{accounts:readonly PartyFinancialAccountSummary[]}):React.JSX.Element{
 const {t}=useTranslation('parties')
 return <div className="space-y-1">{accounts.length?accounts.map(a=>{const Icon=a.accountType==='RECEIVABLE'?ArrowDownLeft:ArrowUpRight;return <div key={a.id} className="flex items-center gap-1.5 text-xs whitespace-nowrap"><Icon size={13} aria-hidden/><span title={t('opening.'+a.accountType)} className="sr-only">{t('opening.'+a.accountType)}</span><bdi>{partyMoney(a.balanceMinor,a.currencyMinorUnits,a.currencyCode)}</bdi></div>}):'—'}</div>
}
