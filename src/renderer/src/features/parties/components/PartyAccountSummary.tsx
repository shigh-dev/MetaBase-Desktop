import { UiTable, UiTableHead, UiTh, UiTd } from '../../../components/ui/UiTable'
import { formatDisplayScaled } from '../../../lib/number-format'
import { ArrowDownLeft,ArrowUpRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PartyFinancialAccountSummary } from '../../../../../shared/contracts/party-opening'
export const partyMoney=(value:string,scale:number,currency:string)=>`${formatDisplayScaled(value,scale)} ${currency}`
export default function PartyAccountSummary({accounts,selected,onSelect}:{accounts:readonly PartyFinancialAccountSummary[];selected:string|null;onSelect:(id:string)=>void}):React.JSX.Element{
 const {t}=useTranslation('parties')
 return <UiTable density="compact" label={t('opening.title')}>
 <UiTableHead><tr><UiTh>{t('accounts.fields.accountType')}</UiTh><UiTh align="end">{t('opening.title')}</UiTh><UiTh align="end">{t('opening.balance')}</UiTh></tr></UiTableHead>
 <tbody>{accounts.map(a=>{const Icon=a.accountType==='RECEIVABLE'?ArrowDownLeft:ArrowUpRight;return <tr key={a.id} data-selected={selected===a.id}>
 <UiTd><button type="button" aria-pressed={selected===a.id} onClick={()=>onSelect(a.id)} className="mb-pro-row-button"><Icon size={16} aria-hidden/>{t('opening.'+a.accountType)} · <bdi>{a.currencyCode}</bdi></button></UiTd>
 <UiTd numeric><bdi dir="ltr" className="mb-pro-number">{partyMoney(a.openingMinor,a.currencyMinorUnits,a.currencyCode)}</bdi></UiTd>
 <UiTd numeric><bdi dir="ltr" className={'mb-pro-number font-semibold '+(BigInt(a.balanceMinor)<0n?'text-warning':'text-content')}>{partyMoney(a.balanceMinor,a.currencyMinorUnits,a.currencyCode)}</bdi></UiTd>
 </tr>})}</tbody>
 </UiTable>
}
export function PartyCompactBalances({accounts}:{accounts:readonly PartyFinancialAccountSummary[]}):React.JSX.Element{
 const {t}=useTranslation('parties')
 return <div className="space-y-1">{accounts.length?accounts.map(a=>{const Icon=a.accountType==='RECEIVABLE'?ArrowDownLeft:ArrowUpRight;return <div key={a.id} className="flex items-center gap-1.5 text-xs whitespace-nowrap"><Icon size={13} aria-hidden/><span title={t('opening.'+a.accountType)} className="sr-only">{t('opening.'+a.accountType)}</span><bdi>{partyMoney(a.balanceMinor,a.currencyMinorUnits,a.currencyCode)}</bdi></div>}):'—'}</div>
}
