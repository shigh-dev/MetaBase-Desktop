// src/renderer/src/features/sales/components/SalesOrderListItems.tsx
import {useTranslation} from 'react-i18next'
export interface SalesOrderPresentation {readonly id:string;readonly orderCode:string;readonly status:string}
export default function SalesOrderListItems<T extends SalesOrderPresentation>({items,selectedId,onSelect}:{items:readonly T[];selectedId:string|null;onSelect:(row:T)=>void}):React.JSX.Element {
 const {t}=useTranslation('sales')
 return <div className="space-y-2">{items.map(item=><button type="button" key={item.id} onClick={()=>onSelect(item)} aria-pressed={selectedId===item.id} className={`flex w-full flex-wrap items-center justify-between gap-1 rounded-app-md border px-3 py-2 text-start text-sm focus-visible:outline-2 focus-visible:outline-brand ${selectedId===item.id?'border-brand bg-surface-secondary':'border-line bg-surface'}`}><bdi className="font-semibold">{item.orderCode}</bdi><span className="rounded-app-sm bg-surface-secondary px-2 py-0.5 text-xs text-content-secondary">{t(`statuses.${item.status}`,{defaultValue:item.status})}</span></button>)}</div>
}
