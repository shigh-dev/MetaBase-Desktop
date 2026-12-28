import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { UiTable, UiTableHead, UiTh, UiTd, UiCellText } from '../../../components/ui/UiTable'
import { UiIconButton } from '../../../components/ui/UiButton'

export interface PurchaseOrderPresentation {
  readonly id: string
  readonly orderCode: string
  readonly supplierName?: string | null
  readonly warehouseName?: string | null
  readonly status: string
  readonly orderDate: string | null
  readonly expectedLineCount: number | null
}
export default function PurchaseOrderTable<T extends PurchaseOrderPresentation>({items,blocked,onSelect,lineCountLabel}:{items:readonly T[];blocked:boolean;lineCountLabel?:string;onSelect:(row:T)=>void}):React.JSX.Element {
  const {t,i18n}=useTranslation('purchasing')
  const lang=i18n.language.startsWith('ps')?'ps':i18n.language.startsWith('en')?'en':'fa'
  const locale=lang==='en'?'en-GB':lang==='ps'?'ps-AF':'fa-AF'
  const dateFormat=new Intl.DateTimeFormat(locale)
  return <UiTable density="compact" label={t('sections.orders')}>
    <UiTableHead><tr>
      <UiTh>{t('fields.orderCode')}</UiTh>
      <UiTh>{t('fields.supplier')}</UiTh>
      <UiTh>{{fa:'گدام',ps:'ګدام',en:'Warehouse'}[lang]}</UiTh>
      <UiTh align="center">{t('fields.status')}</UiTh>
      <UiTh align="end">{lineCountLabel??t('fields.lines')}</UiTh>
      <UiTh>{{fa:'تاریخ سفارش',ps:'د فرمایش نېټه',en:'Order date'}[lang]}</UiTh>
      <UiTh align="center"><span className="sr-only">{t('actions.view')}</span></UiTh>
    </tr></UiTableHead>
    <tbody>{items.map(order=><tr key={order.id} className={blocked?'':'cursor-pointer'} onClick={()=>{if(!blocked)onSelect(order)}}>
      <UiTd><bdi className="font-semibold mb-pro-number">{order.orderCode}</bdi></UiTd>
      <UiTd><UiCellText value={order.supplierName}/></UiTd>
      <UiTd><UiCellText value={order.warehouseName}/></UiTd>
      <UiTd align="center">{t(`orderStatuses.${order.status}`,{defaultValue:order.status})}</UiTd>
      <UiTd numeric><bdi>{order.expectedLineCount??'—'}</bdi></UiTd>
      <UiTd><bdi className="mb-pro-number">{order.orderDate&&Number.isFinite(Date.parse(order.orderDate))?dateFormat.format(new Date(order.orderDate)):'—'}</bdi></UiTd>
      <UiTd align="center"><UiIconButton compact disabled={blocked} label={t('actions.view')+' '+order.orderCode} icon={<ChevronRight size={16} className="rtl:rotate-180"/>} onClick={e=>{e.stopPropagation();onSelect(order)}}/></UiTd>
    </tr>)}</tbody>
  </UiTable>
}
