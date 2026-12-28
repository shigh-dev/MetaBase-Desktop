import { UiTable, UiTableHead, UiTh, UiTd, UiCellText } from '../../../components/ui/UiTable'
// src/renderer/src/features/purchasing/components/PurchaseInvoiceListItems.tsx
import {ArrowRight} from 'lucide-react'
import {useTranslation} from 'react-i18next'
export interface PurchaseInvoicePresentation {readonly id:string;readonly invoiceCode:string;readonly supplierName:string|null;readonly invoiceDate:string|null;readonly status:string;readonly expectedLineCount:number|null}
export default function PurchaseInvoiceListItems<T extends PurchaseInvoicePresentation>({items,onSelect,lineCountLabel}:{items:readonly T[];onSelect:(row:T)=>void;lineCountLabel?:string}):React.JSX.Element {
 const {t,i18n}=useTranslation('purchasing')
 const tr=(fa:string,ps:string,en:string)=>i18n.language.startsWith('ps')?ps:i18n.language.startsWith('fa')?fa:en
 return <UiTable density="compact" label={t('sections.invoices')}>
          <UiTableHead>
          <tr>
          <UiTh>{tr('فاکتور','بل','Invoice')}</UiTh>
          <UiTh>{tr('فروشنده','پلورونکی','Supplier')}</UiTh>
          <UiTh>{t('fields.invoiceDate')}</UiTh>
          <UiTh>{t('fields.status')}</UiTh>
          <UiTh align="end">{lineCountLabel??t('fields.lines')}</UiTh>
          </tr>
          </UiTableHead>
          <tbody>{items.map(invoice=><tr key={invoice.id}>
          <UiTd><button type="button" className="mb-pro-row-button" onClick={()=>onSelect(invoice)}><bdi>{invoice.invoiceCode}</bdi><ArrowRight size={14} className="rtl:rotate-180" aria-hidden="true"/></button></UiTd>
          <UiTd><UiCellText value={invoice.supplierName}/></UiTd>
          <UiTd><bdi dir="ltr" className="mb-pro-number">{invoice.invoiceDate?.slice(0,10)??'—'}</bdi></UiTd>
          <UiTd>{t(`invoiceStatuses.${invoice.status}`,{defaultValue:invoice.status})}</UiTd>
          <UiTd numeric><bdi dir="ltr" className="mb-pro-number">{invoice.expectedLineCount??'—'}</bdi></UiTd>
          </tr>)}</tbody>
          </UiTable>
}
