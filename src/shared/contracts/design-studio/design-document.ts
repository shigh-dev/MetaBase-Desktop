// Versioned, deliberately restricted document model, independent of GrapesJS internals.
import type { PrintSettings } from '../printing/printing-template'

export const STUDIO_SCHEMA_VERSION = 1 as const
export const STUDIO_LIMITS = Object.freeze({
  layoutBytes: 42_000, projectBytes: 740_000, assetChars: 620_000,
  images: 8, imagePixels: 8_000_000, sections: 32, nodes: 96, text: 1500
})
export const STUDIO_FONTS = ['Arial', 'Times New Roman', 'Tahoma', 'Noto Sans Arabic', 'Segoe UI', 'Verdana'] as const
export type StudioFont = typeof STUDIO_FONTS[number]
export const DEFAULT_STUDIO_FONT = 'Arial' as const
export const DEFAULT_PRINT_FONT_STACK = 'Arial,"Times New Roman",sans-serif'
/** Match editable element fonts in the designer and the print renderer. */
export function studioFontFamily(font: StudioFont): string {
  if (font === DEFAULT_STUDIO_FONT) return DEFAULT_PRINT_FONT_STACK
  if (font === 'Times New Roman') return '"Times New Roman",Arial,sans-serif'
  return '"'+font+'",'+DEFAULT_PRINT_FONT_STACK
}
export interface StudioStyle {
  font: StudioFont
  size: number
  bold: boolean
  italic: boolean
  color: string
  background: string
  align: 'start' | 'center' | 'end'
  borderColor: string
  border: number
  radius: number
  padding: number
  opacity: number
  underline?: boolean
  lineHeight?: number
  letterSpacing?: number
  verticalAlign?: 'top' | 'middle' | 'bottom'
  borderStyle?: 'solid' | 'dashed' | 'dotted' | 'double'
  widthPercent?: number
  placement?: 'start' | 'center' | 'end'
  flipX?: boolean
  flipY?: boolean
}
export const DEFAULT_STUDIO_STYLE: Readonly<StudioStyle> = Object.freeze({
  font: DEFAULT_STUDIO_FONT, size: 10, bold: false, italic: false, color: '#253442',
  background: 'transparent', align: 'start', borderColor: '#CAD5E0',
  border: 0, radius: 0, padding: 1, opacity: 100
})
export interface StudioRect { x: number; y: number; width: number; height: number }
export type StudioGroup = 'header' | 'party' | 'metadata' | 'summary' | 'branding' | 'notes' | 'signatures' | 'footer'
export interface StudioColumnStyle { key: string; weight: number; align: StudioStyle['align'] }
interface BaseNode { id: string; style: StudioStyle }
export type StudioNode =
  | (BaseNode & { type: 'text'; text: string })
  | (BaseNode & { type: 'field'; key: string; label: boolean })
  | (BaseNode & { type: 'image'; assetId: string; fit: 'contain' | 'cover' | 'fill' })
  | (BaseNode & { type: 'shape'; shape: 'rectangle' | 'ellipse' | 'line' })
  | (BaseNode & { type: 'code'; format: 'qr' | 'code128'; value: string; binding: boolean })
  | (BaseNode & { type: 'group'; group: StudioGroup })
  | (BaseNode & { type: 'table'; target: string; columns: readonly StudioColumnStyle[]; repeatHeader: boolean; stripes: boolean; headerColor: string; headerTextColor: string })
export type StudioCanvasNode = Exclude<StudioNode, {type:'group'} | {type:'table'}> & {rect: StudioRect; rotation: number; locked: boolean}
export type StudioSection = { id: string; kind: 'canvas'; height: number; nodes: readonly StudioCanvasNode[] }
  | { id: string; kind: 'flow'; gap: number; node: StudioNode }
export type StudioWatermark = { mode: 'text' | 'image'; value: string; opacity: number; rotation: number; width: number; height: number; x: number; y: number; color: string; font: StudioFont; repeat: 'all' | 'first' }
export interface StudioMargins { top: number; right: number; bottom: number; left: number }
export interface StudioLayout {
  version: 1
  settings: PrintSettings
  margins: StudioMargins
  sections: readonly StudioSection[]
  watermark: StudioWatermark | null
}
export interface StudioAssetMeta { id: string; mime: 'image/png' | 'image/jpeg'; width: number; height: number; chars: number }
export interface StudioAsset extends StudioAssetMeta { dataUrl: string }
export interface StudioProject { layout: StudioLayout; assets: readonly StudioAsset[] }
export const STUDIO_PAPERS = {
  A4: [210, 297], A5: [148, 210], Letter: [215.9, 279.4], Legal: [215.9, 355.6],
  '80mm': [80, 200], '58mm': [58, 200]
} as const
export function studioPageSize(settings: PrintSettings) {
  const [w,h] = STUDIO_PAPERS[settings.paper]
  return settings.orientation === 'landscape' ? {width:h,height:w} : {width:w,height:h}
}
