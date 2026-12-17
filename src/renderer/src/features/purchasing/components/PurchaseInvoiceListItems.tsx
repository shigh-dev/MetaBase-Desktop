// src/renderer/src/features/purchasing/components/PurchaseInvoiceListItems.tsx
import {ArrowRight} from 'lucide-react'
import {useTranslation} from 'react-i18next'
export interface PurchaseInvoicePresentation {readonly id:string;readonly invoiceCode:string;readonly supplierName:string|null;readonly invoiceDate:string|null;readonly status:string;readonly expectedLineCount:number|null}
export default function PurchaseInvoiceListItems<T extends PurchaseInvoicePresentation>({items,onSelect,lineCountLabel}:{items:readonly T[];onSelect:(row:T)=>void;lineCountLabel?:string}):React.JSX.Element {
 const {t}=useTranslation('purchasing')
 return <ul className="divide-y divide-line">{items.map(invoice=><li key={invoice.id}><button type="button" className="w-full flex items-center justify-between gap-3 rounded-app-sm px-3 py-2 text-start hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand" onClick={()=>onSelect(invoice)}><span className="min-w-0 text-sm"><bdi className="font-semibold">{invoice.invoiceCode}</bdi><span className="block truncate text-content-secondary">{invoice.supplierName??'—'} · <bdi>{invoice.invoiceDate?.slice(0,10)??'—'}</bdi></span><span className="block text-xs">{t(`invoiceStatuses.${invoice.status}`,{defaultValue:invoice.status})} · {invoice.expectedLineCount??'—'} {lineCountLabel??t('fields.lines')}</span></span><ArrowRight size={18} aria-hidden className="shrink-0 rtl:rotate-180"/></button></li>)}</ul>
}
