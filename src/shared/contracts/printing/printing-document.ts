/** Trusted, server-side document snapshot. Never accept this shape from a renderer RPC. */
export interface PrintField { readonly key?: string; readonly label: string; readonly value: string; readonly direction?: 'auto' | 'ltr' | 'rtl' }
export interface PrintBranding { readonly name: string; readonly lines: readonly string[]; readonly logoDataUrl?: string }
export interface PrintFieldGroup { readonly title: string; readonly fields: readonly PrintField[] }
export interface PrintColumn { readonly key?: string; readonly title: string; readonly weight: number; readonly align?: 'start' | 'center' | 'end'; readonly direction?: 'auto' | 'ltr' | 'rtl' }
export interface PrintTable { readonly key?: string; readonly title: string; readonly columns: readonly PrintColumn[]; readonly rows: readonly (readonly string[])[]; readonly emptyText: string; readonly subtotal?: readonly PrintField[] }
export interface PrintDocument {
  readonly title: string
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
/** Exact base-10 rendering, with no conversion to floating point or currency mixing. */
export function formatPrintScaled(value: string, scale: number): string {
  if (!/^-?\d{1,100}$/.test(value) || !Number.isInteger(scale) || scale < 0 || scale > 18) throw new Error('INVALID_PRINT_NUMBER')
  const n = BigInt(value), digits = (n < 0n ? -n : n).toString().padStart(scale + 1, '0')
  return (n < 0n ? '-' : '') + (scale ? digits.slice(0, -scale) + '.' + digits.slice(-scale) : digits)
}
