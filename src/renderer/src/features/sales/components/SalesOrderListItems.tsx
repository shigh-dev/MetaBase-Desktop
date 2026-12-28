import { UiTable, UiTableHead, UiTh, UiTd } from '../../../components/ui/UiTable'
// src/renderer/src/features/sales/components/SalesOrderListItems.tsx
import {useTranslation} from 'react-i18next'
export interface SalesOrderPresentation {readonly id:string;readonly orderCode:string;readonly status:string}
export default function SalesOrderListItems<T extends SalesOrderPresentation>({items,selectedId,onSelect}:{items:readonly T[];selectedId:string|null;onSelect:(row:T)=>void}):React.JSX.Element {
 const {t}=useTranslation('sales')
 return <UiTable density="compact" label={t('sections.orders')}>
          <UiTableHead>
          <tr>
          <UiTh>{t('fields.orderCode')}</UiTh>
          <UiTh>{t('fields.status')}</UiTh>
          </tr>
          </UiTableHead>
          <tbody>{items.map(item=><tr key={item.id} data-selected={selectedId===item.id}>
          <UiTd><button type="button" className="mb-pro-row-button" aria-pressed={selectedId===item.id} onClick={()=>onSelect(item)}><bdi>{item.orderCode}</bdi></button></UiTd>
          <UiTd>{t(`statuses.${item.status}`,{defaultValue:item.status})}</UiTd>
          </tr>)}</tbody>
          </UiTable>
}
