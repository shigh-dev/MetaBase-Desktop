import PrintButton from "../../printing/components/PrintButton"
import PartyEvidencePicker from "./PartyEvidencePicker"
import type {PartyOpeningScope} from "../../../../../shared/contracts/party-opening"
import { ChevronLeft,ChevronRight,RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PartyOpeningListResult,PartyOpeningRecord } from '../../../../../shared/contracts/party-opening'
import { partyMoney as money } from './PartyAccountSummary'
const btn='inline-flex min-h-8 items-center justify-center rounded-app-sm border border-line px-2 hover:bg-surface-secondary disabled:opacity-50'
export default function PartyDocumentHistory({scope,result,canWrite,disabled,onCorrect,onPage}:{scope:PartyOpeningScope;result:PartyOpeningListResult;canWrite:boolean;disabled:boolean;onCorrect:(row:PartyOpeningRecord)=>void;onPage:(page:number)=>void}):React.JSX.Element{
 const {t,i18n}=useTranslation('parties'),page=result.page
 const rtl=!i18n.language.startsWith('en'),Prev=rtl?ChevronRight:ChevronLeft,Next=rtl?ChevronLeft:ChevronRight
 return <>
    <div className="mb-pro-table-scroll">
      <table className="mb-pro-table w-full text-start text-xs"><thead className="border-b border-line text-content-secondary"><tr>{['reference','paperDate','amount','description','status'].map(k=><th key={k} className="p-2 text-start">{t('opening.'+k)}</th>)}<th className="p-2"/></tr></thead><tbody>
      {result.items.map(row=><tr key={row.id} className="border-b border-line align-top">
        <td className="p-2"><span className="font-medium">{row.paperReference}</span><bdi className="block max-w-44 break-all text-content-secondary" title={row.documentCode}>{row.documentCode}</bdi></td>
        <td className="p-2"><bdi>{row.paperDate}</bdi></td>
        <td className="p-2"><span className="block">{t('opening.'+row.accountType)}</span><bdi className="font-semibold">{money(row.amountMinor,row.currencyMinorUnits,row.currencyCode)}</bdi></td>
        <td className="p-2 max-w-64 break-words">{row.description}</td>
        <td className="p-2">{t(row.reversesOpeningId?'opening.correction':row.reversed?'opening.corrected':'opening.posted')}</td>
        <td className="p-2"><div className="flex flex-wrap gap-1"><PrintButton source={{...scope,documentType:"parties.opening",documentId:row.id}} disabled={disabled}/><PartyEvidencePicker scope={scope} kind="OPENING" documentId={row.id} canWrite={canWrite} disabled={disabled}/>{canWrite&&row.canReverse&&<button type="button" title={t('opening.correct')} aria-label={t('opening.correct')} className={btn} disabled={disabled} onClick={()=>onCorrect(row)}><RotateCcw size={15}/></button>}</div></td>
      </tr>)}</tbody></table>
    </div>
    {result.items.length===0&&<p className="py-3 text-xs text-content-secondary">{t('opening.empty')}</p>}
    {result.total>result.pageSize&&<div className="flex justify-between items-center"><bdi className="text-xs">{page} / {Math.max(1,Math.ceil(result.total/result.pageSize))}</bdi><div className="flex gap-1"><button type="button" aria-label={t('actions.previous')} className={btn} disabled={page<=1||disabled} onClick={()=>onPage(page-1)}><Prev size={15}/></button><button type="button" aria-label={t('actions.next')} className={btn} disabled={page*result.pageSize>=result.total||disabled} onClick={()=>onPage(page+1)}><Next size={15}/></button></div></div>}
 </>
}
