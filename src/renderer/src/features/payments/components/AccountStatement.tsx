import { useEffect,useState } from 'react'
import { ChevronLeft,ChevronRight,ArrowUpRight,ArrowDownLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PartySettlementAccount } from '../../../../../shared/contracts/payments/party-settlements'
import { movementAmounts,movementKind,numericReceiptNumber,visibleInvoiceNumber } from '../../../../../shared/contracts/payments/payment-display'
import { usePartyStatement } from '../../parties/hooks/usePartyFinancialAccount'
import type { PaymentsPanelProps } from '../PaymentsWorkspace'
import { financeMoney,financialButton } from './AllocationEditor'

export default function AccountStatement({account,scope,revision}:{account:PartySettlementAccount;scope:PaymentsPanelProps['scope'];revision:number}){
 const {t,i18n}=useTranslation('payments'),[page,setPage]=useState(1)
 const read=usePartyStatement({...scope,partyId:account.partyId,accountId:account.id,page,pageSize:20},JSON.stringify([scope,account.id,revision]))
 const rtl=!i18n.language.startsWith('en'),Prev=rtl?ChevronRight:ChevronLeft,Next=rtl?ChevronLeft:ChevronRight
 useEffect(()=>{if(read.data&&page>Math.max(1,Math.ceil(read.data.total/20)))setPage(Math.max(1,Math.ceil(read.data.total/20)))},[read.data,page])
 return <section className="space-y-2" aria-busy={read.loading}>
  {read.loading&&<p role="status" className="text-xs">{t('unified.loading')}</p>}
  {read.error&&<p role="alert" className="text-xs text-danger">{t('unified.blocked')}</p>}
  {read.data&&<>
   <div className="mb-pro-table-scroll rounded-app-md border border-line">
    <table className="mb-pro-table w-full text-xs"><thead className="bg-surface-secondary"><tr>{['date','purpose','document','increase','decrease','balance'].map(k=><th key={k} className="p-2 text-start whitespace-nowrap">{t('unified.'+k)}</th>)}</tr></thead>
     <tbody className="divide-y divide-line">{read.data.items.map(r=>{
      const kind=r.movementKind??movementKind(r.sourceType,null,false)
      const number=visibleInvoiceNumber(r.invoiceCode??(kind==='INVOICE'?r.documentNumber:null))??numericReceiptNumber(r.receiptNumber)
      const amounts=movementAmounts(account.accountType,r.debitMinor,r.creditMinor)
      const money=(v:string)=>financeMoney(v,account.minorUnits,account.currencyCode)
      const credit=BigInt(r.balanceAfterMinor)<0n
      return <tr key={r.id}>
       <td className="p-2 whitespace-nowrap">{r.accountingDate.slice(0,10)}</td>
       <td className="p-2 whitespace-nowrap">{t('unified.movements.'+kind)}{r.status==='REVERSED'&&<span className="block text-content-secondary">{t('unified.reversed')}</span>}</td>
       <td className="p-2"><bdi className="break-words">{number??'—'}</bdi></td>
       <td className="p-2 whitespace-nowrap">{amounts.increase==='0'?'—':<span className="flex items-center gap-1"><ArrowUpRight size={13}/><bdi>{money(amounts.increase)}</bdi></span>}</td>
       <td className="p-2 whitespace-nowrap">{amounts.decrease==='0'?'—':<span className="flex items-center gap-1"><ArrowDownLeft size={13}/><bdi>{money(amounts.decrease)}</bdi></span>}</td>
       <td className="p-2 whitespace-nowrap font-medium"><bdi>{money(credit?(-BigInt(r.balanceAfterMinor)).toString():r.balanceAfterMinor)}</bdi>{credit&&<span className="block text-content-secondary">{t('unified.balanceFilters.CREDIT')}</span>}</td>
      </tr>
     })}</tbody>
    </table>
    {!read.data.items.length&&<p className="p-3 text-xs text-content-secondary">{t('empty')}</p>}
   </div>
   {read.data.total>20&&<div className="flex items-center justify-between text-xs"><span>{page} / {Math.ceil(read.data.total/20)}</span><div className="flex gap-1"><button type="button" className={financialButton} aria-label={t('unified.previous')} disabled={page<=1} onClick={()=>setPage(v=>v-1)}><Prev size={16}/></button><button type="button" className={financialButton} aria-label={t('unified.next')} disabled={page*20>=read.data!.total} onClick={()=>setPage(v=>v+1)}><Next size={16}/></button></div></div>}
  </>}
 </section>
}
