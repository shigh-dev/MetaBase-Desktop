export type PrintLocale = 'fa' | 'ps' | 'en'
export type PrintDirection = 'rtl' | 'ltr'
export type PrintPaper = 'A4' | 'A5' | 'Letter' | 'Legal' | '80mm' | '58mm'
export type PrintOrientation = 'portrait' | 'landscape'
export interface PrintSettings {
  readonly locale: PrintLocale
  readonly direction: PrintDirection
  readonly paper: PrintPaper
  readonly orientation: PrintOrientation
  readonly monochrome: boolean
  readonly pageNumbers: boolean
}
export const DEFAULT_PRINT_SETTINGS: PrintSettings = Object.freeze({
  locale: 'fa', direction: 'rtl', paper: 'A4', orientation: 'portrait', monochrome: false, pageNumbers: true
})
export interface PrintTemplate {
  readonly id: string
  readonly revision: number
  readonly accent: string
  readonly marginMm: number
  readonly footerGapMm: number
}
export const PROFESSIONAL_REPORT_V1: PrintTemplate = Object.freeze({
  id: 'professional-report', revision: 1, accent: '#243B53', marginMm: 10, footerGapMm: 6
})
export function isPrintSettings(value: unknown): value is PrintSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const v = value as Record<string, unknown>
  return Object.keys(v).length === 6 &&
    (v.locale === 'fa' || v.locale === 'ps' || v.locale === 'en') &&
    (v.direction === 'rtl' || v.direction === 'ltr') &&
    (v.paper === 'A4' || v.paper === 'A5' || v.paper === 'Letter' || v.paper === 'Legal' || v.paper === '80mm' || v.paper === '58mm') &&
    (v.orientation === 'portrait' || (v.orientation === 'landscape' && v.paper !== '80mm' && v.paper !== '58mm')) &&
    typeof v.monochrome === 'boolean' && typeof v.pageNumbers === 'boolean'
}
