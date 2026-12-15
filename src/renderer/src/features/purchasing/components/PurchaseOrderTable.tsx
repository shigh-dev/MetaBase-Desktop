// src/renderer/src/features/purchasing/components/PurchaseOrderTable.tsx
import {ChevronRight} from 'lucide-react'
import {useTranslation} from 'react-i18next'
import {purchasingUiButton} from '../hooks/usePurchasingResources'
export interface PurchaseOrderPresentation {readonly id:string;readonly orderCode:string;readonly supplierName?:string|null;readonly warehouseName?:string|null;readonly status:string;readonly orderDate:string|null;readonly expectedLineCount:number|null}
export default function PurchaseOrderTable<T extends PurchaseOrderPresentation>({items,blocked,onSelect,lineCountLabel}:{items:readonly T[];blocked:boolean;lineCountLabel?:string;onSelect:(row:T)=>void}):React.JSX.Element{
 const {t,i18n}=useTranslation('purchasing')
 const lang=i18n.language.startsWith('ps')?'ps':i18n.language.startsWith('en')?'en':'fa'
 return <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
        <thead className="bg-surface-secondary"><tr>{[t('fields.orderCode'), ({fa:'فروشنده',ps:'پلورونکی',en:'Supplier'}[lang]), t('fields.status'), lineCountLabel??t('fields.lines'), ({fa:'تاریخ سفارش',ps:'د فرمایش نېټه',en:'Order date'}[lang])].map((label,index)=><th key={index} className="p-3 text-start font-medium">{label}</th>)}<th className="p-3"><span className="sr-only">{t('actions.view')}</span></th></tr></thead>
        <tbody>{items.map(order => <tr key={order.id} className={`border-t border-line ${blocked ? '' : 'cursor-pointer hover:bg-surface-secondary'}`} onClick={() => { if (!blocked) onSelect(order) }}>
          <td className="p-3"><bdi className="font-semibold">{order.orderCode}</bdi></td>
          <td className="p-3">{order.supplierName ?? '—'}<p className="text-xs text-content-secondary">{order.warehouseName ?? '—'}</p></td>
          <td className="p-3"><span className="rounded-lg bg-surface-secondary px-2 py-1">{t(`orderStatuses.${order.status}`,{defaultValue:order.status})}</span></td>
          <td className="p-3 tabular-nums">{order.expectedLineCount??'—'}</td>
          <td className="p-3"><bdi>{order.orderDate&&Number.isFinite(Date.parse(order.orderDate))?new Date(order.orderDate).toLocaleDateString(lang === 'en' ? 'en-GB' : lang === 'ps' ? 'ps-AF' : 'fa-AF'):'—'}</bdi></td>
          <td className="p-3"><button type="button" className={purchasingUiButton} disabled={blocked} onClick={e=>{e.stopPropagation();onSelect(order)}} aria-label={t('actions.view') + ' ' + order.orderCode}><ChevronRight className="rtl:rotate-180" size={16} aria-hidden="true"/></button></td>
        </tr>)}</tbody>
      </table></div>
}
