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

function escapeText(value: string | null): string {
  return (value ?? '—').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

export function renderPriceSheetPrint(snapshot: PriceSheetPrintSnapshot, locale: PriceSheetPrintLocale): string {
  const text = labels[locale]
  const rtl = locale !== 'en'
  const currency = snapshot.saleList.currencyCode
  const purchase = snapshot.purchaseList !== null
  const value = (s: string | null) => `<bdi>${escapeText(s)}</bdi>`
  const amount = (s: string, scale: number) => `<bdi dir="ltr">${escapeText(formatSheetAmount(s, scale))}</bdi>`
  const price = (p: SheetPrice | null) => !p ? '—' : p.state === 'CURRENT' ?
    `<strong>${amount(p.amount, p.scale)} <bdi dir="ltr">${escapeText(currency)}</bdi></strong><small>${value(p.unit)} · ${p.taxIncluded ? text.included : text.excluded}</small>` : text.price[p.state]
  let date = snapshot.asOf
  try { date = new Intl.DateTimeFormat(locale === 'fa' ? 'fa-AF' : locale === 'ps' ? 'ps-AF' : 'en-GB', { dateStyle: 'medium', timeStyle: 'medium', timeZone: snapshot.timeZone }).format(new Date(snapshot.asOf)) } catch { date = snapshot.asOf }
  const headers = text.columns.slice(0, purchase ? 9 : 8).map(label => `<th scope="col">${escapeText(label)}</th>`).join('')
  const rows = snapshot.items.map((row, index) => `<tr><td class="number">${index + 1}</td><td>${value(row.code)}</td><th scope="row">${value(row.name)}</th><td>${value(row.category)}</td><td>${value(row.model)}</td><td>${value(row.stockUnit)}</td><td class="numeric">${row.stock.state === 'CURRENT' ? amount(row.stock.amount, row.stock.scale) : text.stock[row.stock.state]}</td><td class="numeric">${price(row.sale)}</td>${purchase ? `<td class="numeric">${price(row.purchase)}</td>` : ''}</tr>`).join('')
  return `<!doctype html><html lang="${locale}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${escapeText(text.title)}</title><style>
@page { size: A4 portrait; margin: 10mm; @bottom-center { content: "${text.page} " counter(page) " / " counter(pages); font: 8pt Arial, sans-serif; color: #444; } }
* { box-sizing: border-box; } html,body { margin: 0; padding: 0; background: white; color: #161616; font: 9pt/1.4 Arial, Tahoma, sans-serif; }
header { border-bottom: 1.5pt solid #333; padding-bottom: 3mm; margin-bottom: 3mm; break-inside: avoid; } h1 { margin: 0; font-size: 15pt; overflow-wrap:anywhere; } h2 { font-size: 12pt; margin: 1mm 0 2mm; } p { margin: 1mm 0; overflow-wrap:anywhere; }
table { width:100%; border-collapse:collapse; table-layout:fixed; font-size:8pt; } thead { display:table-header-group; } tbody { display:table-row-group; } tr { break-inside:avoid; page-break-inside:avoid; }
th,td { border: .45pt solid #b9b9b9; padding: 1.6mm 1mm; text-align:start; vertical-align:top; overflow-wrap:anywhere; } thead th { background:#e9e9e9; font-weight:bold; } tbody th { font-weight:600; } tbody tr:nth-child(even) { background:#f6f6f6; } .number,.numeric { font-variant-numeric:tabular-nums; } .numeric { text-align:end; } small { display:block; font-size:7pt; color:#333; font-weight:normal; } bdi { unicode-bidi:isolate; } .hint { margin-top:3mm; font-size:8pt; color:#333; }
</style></head><body><header><h1>${value(snapshot.businessName)}</h1><h2>${text.title}</h2><p>${text.branch}: ${value(snapshot.branchName)} · ${text.saleList}: ${value(snapshot.saleList.name)} (${value(currency)})${snapshot.purchaseList ? ` · ${text.purchaseList}: ${value(snapshot.purchaseList.name)}` : ''}</p><p>${text.date}: ${value(date)} (${value(snapshot.timeZone)}) · ${text.total}: ${snapshot.items.length}</p></header><table><colgroup>${(purchase ? [5,12,20,11,9,8,10,13,12] : [5,13,24,13,11,9,11,14]).map(width => `<col style="width:${width}%">`).join('')}</colgroup><thead><tr>${headers}</tr></thead><tbody>${rows}</tbody></table><p class="hint">${text.hint}</p></body></html>`
}
