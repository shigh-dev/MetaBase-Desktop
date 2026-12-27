// src/main/modules/pricing/pricing.sheet.print-template.ts

import { formatSheetAmount } from '../../../shared/contracts/pricing/product-price-sheet'
import type { PriceSheetPrintLocale, SheetPrice } from '../../../shared/contracts/pricing/product-price-sheet'
import type { PriceSheetPrintSnapshot } from './pricing.sheet.service'

const labels = {
  en: { title: 'Product prices', branch: 'Branch', saleList: 'Selling list', purchaseList: 'Purchase reference list', date: 'Snapshot', total: 'Products', page: 'Page',
    columns: ['#', 'Code', 'Product', 'Category', 'Model', 'Stock unit', 'Available stock', 'Selling price', 'Purchase reference'],
    price: { MISSING: 'No price', VARIANTS: 'Variant prices', REVIEW: 'Review required', NOT_APPLICABLE: 'Not applicable' },
    stock: { UNREGISTERED: 'Not registered', REVIEW: 'Review required', NOT_TRACKED: 'Not tracked' }, included: 'Tax included', excluded: 'Tax excluded',
    hint: 'Recorded available branch stock across warehouses. Prices are per default unit, not an invoice quote. Purchase reference is not actual cost.' },
  fa: { title: 'قیمت اجناس', branch: 'شعبه', saleList: 'لیست فروش', purchaseList: 'لیست مرجع خرید', date: 'زمان تهیه شیت', total: 'تعداد اجناس', page: 'صفحه',
    columns: ['شماره', 'کد', 'نام جنس', 'دسته‌بندی', 'مدل', 'واحد موجودی', 'موجودی قابل‌دسترس', 'قیمت فروش', 'مرجع خرید'],
    price: { MISSING: 'بدون قیمت', VARIANTS: 'قیمت گونه‌ای', REVIEW: 'نیازمند بررسی', NOT_APPLICABLE: 'نامرتبط' },
    stock: { UNREGISTERED: 'ثبت نشده', REVIEW: 'نیازمند بررسی', NOT_TRACKED: 'بدون مدیریت موجودی' }, included: 'شامل مالیات', excluded: 'بدون مالیات',
    hint: 'موجودی قابل‌دسترس ثبت‌شده گدام‌های شعبه. قیمت‌ها برای یک واحد پیش‌فرض‌اند، نه پیش‌فاکتور. قیمت مرجع خرید هزینه واقعی نیست.' },
  ps: { title: 'د توکو بیې', branch: 'څانګه', saleList: 'د پلور لېست', purchaseList: 'د پېر مرجع لېست', date: 'د معلوماتو وخت', total: 'د توکو شمېر', page: 'مخ',
    columns: ['شمېره', 'کوډ', 'توکی', 'وېشنيزه', 'ماډل', 'د زېرمې واحد', 'شته اندازه', 'د پلور بیه', 'د پېر مرجع'],
    price: { MISSING: 'بیه نشته', VARIANTS: 'د بڼو بیې', REVIEW: 'کتنې ته اړتیا', NOT_APPLICABLE: 'د تطبیق وړ نه ده' },
    stock: { UNREGISTERED: 'ثبت شوې نه ده', REVIEW: 'کتنې ته اړتیا', NOT_TRACKED: 'زېرمې نه څارل کېږي' }, included: 'له مالیې سره', excluded: 'له مالیې پرته',
    hint: 'د څانګې په ګدامونو کې ثبت شوې شته زېرمه. بیې د یوه ټاکلي واحد لپاره دي، نه د بل محاسبه. د پېر مرجع اصلي لګښت نه دی.' }
} as const

import type { PrintDocument } from '../../../shared/contracts/printing/printing-document'

export function priceSheetDocument(snapshot: PriceSheetPrintSnapshot, locale: PriceSheetPrintLocale): PrintDocument {
  const text=labels[locale], currency=snapshot.saleList.currencyCode, purchase=snapshot.purchaseList!==null
  const price=(p:SheetPrice|null, currencyCode:string)=>!p?'—':p.state==='CURRENT'?`${formatSheetAmount(p.amount,p.scale)} ${currencyCode}\n${p.unit} · ${p.taxIncluded?text.included:text.excluded}`:text.price[p.state]
  let date=snapshot.asOf
  try{date=new Intl.DateTimeFormat(locale==='fa'?'fa-AF':locale==='ps'?'ps-AF':'en-GB',{dateStyle:'medium',timeStyle:'medium',timeZone:snapshot.timeZone}).format(new Date(date))}catch{/* keep ISO date */}
  const weights=[4,10,21,12,10,9,11,15,15]
  const keys=['number','code','product','category','model','unit','stock','sale-price','purchase-price']
  return {title:text.title,branding:{name:snapshot.businessName,lines:[snapshot.branchName]},
    metadata:{title:text.date,fields:[{key:"date",label:text.date,value:date},{key:"branch",label:text.branch,value:snapshot.branchName}]},
    party:{title:text.saleList,fields:[{key:"sale-list",label:text.saleList,value:snapshot.saleList.name},...(snapshot.purchaseList?[{key:"purchase-list",label:text.purchaseList,value:snapshot.purchaseList.name}]:[])]},
    tables:[{key:"items",title:text.title,emptyText:'—',columns:text.columns.slice(0,purchase?9:8).map((title,i)=>({key:keys[i]!,title,weight:weights[i]??10,align:i===0?'center' as const:i>=6?'end' as const:'start' as const})),rows:snapshot.items.map((r,i)=>[String(i+1),r.code,r.name,r.category??'—',r.model??'—',r.stockUnit??'—',r.stock.state==='CURRENT'?formatSheetAmount(r.stock.amount,r.stock.scale):text.stock[r.stock.state],price(r.sale,currency),...(purchase?[price(r.purchase,snapshot.purchaseList!.currencyCode)]:[])])}],
    summary:{title:text.total,fields:[{key:"count",label:text.total,value:String(snapshot.items.length)}]},footer:[text.hint]}
}
