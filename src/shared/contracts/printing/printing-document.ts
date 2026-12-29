/** Trusted, server-side document snapshot. Never accept this shape from a renderer RPC. */
export interface PrintField { readonly key?: string; readonly label: string; readonly value: string; readonly direction?: 'auto' | 'ltr' | 'rtl' }
export interface PrintBranding { readonly name: string; readonly lines: readonly string[]; readonly logoDataUrl?: string }
export interface PrintFieldGroup { readonly title: string; readonly fields: readonly PrintField[] }
export interface PrintColumn { readonly key?: string; readonly title: string; readonly weight: number; readonly align?: 'start' | 'center' | 'end'; readonly direction?: 'auto' | 'ltr' | 'rtl' }
export interface PrintTable { readonly key?: string; readonly title: string; readonly columns: readonly PrintColumn[]; readonly rows: readonly (readonly string[])[]; readonly emptyText: string; readonly subtotal?: readonly PrintField[] }
export interface PrintDocument {
  readonly title: string
  /** Server-only additional authorization for account details in print artifacts. */
  readonly requiresPartyFinancialAccess?: boolean
  readonly branding: PrintBranding
  readonly party?: PrintFieldGroup
  readonly metadata?: PrintFieldGroup
  readonly subtitle?: string
  readonly tables: readonly PrintTable[]
  readonly summary?: PrintFieldGroup
  readonly notes?: readonly string[]
  readonly signatures?: readonly string[]
  readonly footer?: readonly string[]
}
/** The account group remains available to explicitly bound legacy template fields.
 * The standard summary block is omitted when its structured tables are present. */
export function visiblePrintSummary(doc: PrintDocument): PrintFieldGroup | undefined {
  return doc.tables.some(t => t.key === 'invoice-settlement') ? undefined : doc.summary
}
export interface InvoiceAccountTableRow {
  currencyCode: string
  total: string
  paid: string
  remaining: string
  before: string
  after: string
  status: string
  returned?: string
  refunded?: string
  credit?: string
}
export const invoiceAccountTableWords = {
  fa: { settlement:'تسویه فاکتور', title:'مانده حساب', adjustments:'تعدیلات فاکتور', currency:'ارز', total:'مجموع', paid:'پرداخت', remaining:'باقی‌مانده', before:'مانده قبلی', after:'مانده فعلی', status:'وضعیت', returned:'برگشت', refunded:'بازپرداخت', credit:'اعتبار' },
  ps: { settlement:'د بل تصفیه', title:'د حساب پاتې', adjustments:'د بل سمونونه', currency:'اسعار', total:'ټول', paid:'تادیه', remaining:'پاتې', before:'مخکینی پاتې', after:'اوسنی پاتې', status:'حالت', returned:'بېرته ستنول', refunded:'بېرته تادیه', credit:'اعتبار' },
  en: { settlement:'Invoice settlement', title:'Account balances', adjustments:'Invoice adjustments', currency:'Currency', total:'Total', paid:'Paid', remaining:'Outstanding', before:'Previous balance', after:'Current balance', status:'Status', returned:'Returned', refunded:'Refunded', credit:'Credit' }
} as const
/** Compact financial tables, with the currency once per row and no repeated dates. */
export function invoiceAccountTables(locale: keyof typeof invoiceAccountTableWords, rows: readonly InvoiceAccountTableRow[]): PrintTable[] {
  const w = invoiceAccountTableWords[locale]
  type Key = keyof Omit<InvoiceAccountTableRow,'currencyCode'> | 'currencyCode'
  const column = (key:Key, weight:number):PrintColumn => ({
    key:key==='currencyCode'?'currency':key, title:w[key==='currencyCode'?'currency':key], weight,
    align:key==='status'||key==='currencyCode'?'center':'end',
    direction:key==='status'?'auto':'ltr'
  })
  const billRows=rows.filter(r=>r.total!=='—')
  const table=(key:string,title:string,keys:readonly Key[],weights:readonly number[],values:readonly InvoiceAccountTableRow[]):PrintTable=>({
    key,title,columns:keys.map((k,i)=>column(k,weights[i]!)),rows:values.map(r=>keys.map(k=>r[k]??'—')),emptyText:'—'
  })
  const adjustments=(['returned','refunded','credit'] as const).filter(k=>billRows.some(r=>r[k]!==undefined))
  return [
    table('invoice-settlement',w.settlement,['currencyCode','total','paid','remaining','status'],[.8,1.3,1.3,1.3,1.5],billRows),
    ...(adjustments.length?[table('invoice-adjustments',w.adjustments,['currencyCode',...adjustments],[.8,...adjustments.map(()=>1.5)],billRows)]:[]),
    table('account-balances',w.title,['currencyCode','before','after'],[.8,2,2],rows)
  ]
}
/** Exact base-10 rendering, with no conversion to floating point or currency mixing. */
export function formatPrintScaled(value: string, scale: number): string {
  if (!/^-?\d{1,100}$/.test(value) || !Number.isInteger(scale) || scale < 0 || scale > 18) throw new Error('INVALID_PRINT_NUMBER')
  const n = BigInt(value), digits = (n < 0n ? -n : n).toString().padStart(scale + 1, '0')
  return (n < 0n ? '-' : '') + (scale ? digits.slice(0, -scale) + '.' + digits.slice(-scale) : digits)
}

/** Shared by the editor and real print providers. Calendar dates are always
 * Gregorian first, Solar Hijri second, in ASCII digits; a date-only value
 * must never shift to another day because of a time-zone conversion. */
const PRINT_DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/
const PRINT_ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/i
type PrintDateInput = string | Date | null | undefined
type PrintDateFormatters = {
  gregory: Intl.DateTimeFormat
  persian: Intl.DateTimeFormat
  time: Intl.DateTimeFormat
}
const printDateFormatters = new Map<string, PrintDateFormatters>()

function getPrintDateFormatters(timeZone: string): PrintDateFormatters {
  const cached = printDateFormatters.get(timeZone)
  if (cached) return cached
  const dateOptions = { timeZone, numberingSystem: 'latn', year: 'numeric', month: '2-digit', day: '2-digit' } as const
  const formatters = {
    gregory: new Intl.DateTimeFormat('en-GB', { ...dateOptions, calendar: 'gregory' }),
    persian: new Intl.DateTimeFormat('en-GB', { ...dateOptions, calendar: 'persian' }),
    time: new Intl.DateTimeFormat('en-US', { timeZone, numberingSystem: 'latn', hour: '2-digit', minute: '2-digit', hour12: true })
  }
  if (formatters.persian.resolvedOptions().calendar !== 'persian') throw new Error('PRINT_PERSIAN_CALENDAR_UNAVAILABLE')
  if (printDateFormatters.size >= 32) printDateFormatters.clear()
  printDateFormatters.set(timeZone, formatters)
  return formatters
}

function parsePrintDate(value: PrintDateInput): { date: Date; dateOnly: boolean } | null {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? { date: value, dateOnly: false } : null
  if (typeof value !== 'string') return null
  const dateOnly = PRINT_DATE_ONLY.test(value)
  if (!dateOnly && !PRINT_ISO_TIMESTAMP.test(value)) return null
  const day = value.slice(0, 10)
  const calendarDate = new Date(day + 'T00:00:00.000Z')
  if (!Number.isFinite(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== day) return null
  const date = dateOnly ? calendarDate : new Date(value)
  return Number.isFinite(date.getTime()) ? { date, dateOnly } : null
}

function printCalendarDate(formatter: Intl.DateTimeFormat, date: Date): string {
  const parts = formatter.formatToParts(date)
  const part = (type: 'year' | 'month' | 'day') => parts.find(p => p.type === type)?.value ?? ''
  return [part('year').padStart(4, '0'), part('month').padStart(2, '0'), part('day').padStart(2, '0')].join('/')
}

function printClockTime(formatter: Intl.DateTimeFormat, date: Date): string {
  const parts = formatter.formatToParts(date)
  const hour = parts.find(p => p.type === 'hour')?.value
  const minute = parts.find(p => p.type === 'minute')?.value
  const period = parts.find(p => p.type === 'dayPeriod')?.value.toUpperCase()
  return hour && minute && (period === 'AM' || period === 'PM') ? hour.padStart(2, '0') + ':' + minute + ' ' + period : '—'
}

/** Use for an invoice/accounting date or a timestamp whose time is displayed separately. */
export function formatPrintDate(value: PrintDateInput, timeZone = 'UTC'): string {
  const parsed = parsePrintDate(value)
  if (!parsed) return '—'
  try {
    const f = getPrintDateFormatters(parsed.dateOnly ? 'UTC' : timeZone)
    return printCalendarDate(f.gregory, parsed.date) + '\n' + printCalendarDate(f.persian, parsed.date)
  } catch { return '—' }
}

/** Only the clock, for fields whose date is already shown elsewhere. */
export function formatPrintTime(value: PrintDateInput, timeZone = 'UTC'): string {
  const parsed = parsePrintDate(value)
  if (!parsed || parsed.dateOnly) return '—'
  try { return printClockTime(getPrintDateFormatters(timeZone).time, parsed.date) } catch { return '—' }
}

/** Independent timestamps need their own date as well as the clock. */
export function formatPrintDateTime(value: PrintDateInput, timeZone = 'UTC'): string {
  const parsed = parsePrintDate(value)
  if (!parsed) return '—'
  const date = formatPrintDate(value, timeZone)
  if (date === '—' || parsed.dateOnly) return date
  const time = formatPrintTime(value, timeZone)
  return time === '—' ? date : date + '\n' + time
}
