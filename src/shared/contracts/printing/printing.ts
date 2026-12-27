import { isPrintSettings, isPrintTemplateChoice, type PrintSettings, type PrintTemplateChoice } from './printing-template'
export { DEFAULT_PRINT_SETTINGS } from './printing-template'
export const PRINTING_METHODS = Object.freeze({ PREVIEW: 'printing.preview', RELEASE: 'printing.release', PRINTERS: 'printing.printers', SUBMIT: 'printing.submit', EXPORT: 'printing.export' })
export type PrintFilterValue = string | boolean | null
export type PrintFilters = Readonly<Record<string, PrintFilterValue>>
export interface PrintSource { readonly documentType: string; readonly legalEntityId: string; readonly branchId: string; readonly documentId?: string; readonly filters?: PrintFilters }
export interface PrintPreviewRequest { readonly source: PrintSource; readonly settings: PrintSettings; readonly template?: PrintTemplateChoice }
export interface PrintArtifactRequest { readonly artifactId: string }
export interface PrintSubmitRequest extends PrintArtifactRequest { readonly deviceName: string; readonly copies: number }
const idPattern = /^[A-Za-z0-9_-]{1,128}$/
function object(v: unknown): v is Record<string, unknown> { return !!v && typeof v === 'object' && !Array.isArray(v) }
function only(v: Record<string, unknown>, keys: readonly string[]): boolean { return Object.keys(v).every(k => keys.includes(k)) }
export function isPrintSource(v: unknown): v is PrintSource {
  if (!object(v) || !only(v, ['documentType','legalEntityId','branchId','documentId','filters'])) return false
  if (typeof v.documentType !== 'string' || !/^[a-z][a-z0-9-]{0,39}(\.[a-z][a-z0-9-]{0,39}){1,3}$/.test(v.documentType)) return false
  if (typeof v.legalEntityId !== 'string' || !idPattern.test(v.legalEntityId) || typeof v.branchId !== 'string' || !idPattern.test(v.branchId)) return false
  if ((v.documentId === undefined) === (v.filters === undefined)) return false
  if (v.documentId !== undefined) return typeof v.documentId === 'string' && idPattern.test(v.documentId)
  if (!object(v.filters) || Object.keys(v.filters).length > 32) return false
  return Object.entries(v.filters).every(([k,x]) => /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(k) && !['constructor','prototype','legalEntityId','branchId','documentType','documentId','locale','settings'].includes(k) && (x === null || typeof x === 'boolean' || (typeof x === 'string' && x.length <= 512)))
}
export function isPrintPreviewRequest(v: unknown): v is PrintPreviewRequest { return object(v) && only(v,['source','settings','template']) && isPrintSource(v.source) && isPrintSettings(v.settings) && (v.template === undefined || isPrintTemplateChoice(v.template)) }
export function isPrintArtifactRequest(v: unknown): v is PrintArtifactRequest { return object(v) && only(v,['artifactId']) && typeof v.artifactId === 'string' && /^[a-f0-9]{64}$/.test(v.artifactId) }
export function isPrintSubmitRequest(v: unknown): v is PrintSubmitRequest { return object(v) && only(v,['artifactId','deviceName','copies']) && isPrintArtifactRequest({artifactId:v.artifactId}) && typeof v.deviceName === 'string' && v.deviceName.length > 0 && v.deviceName.length <= 256 && !/[\u0000-\u001f\u007f]/.test(v.deviceName) && typeof v.copies === 'number' && Number.isInteger(v.copies) && v.copies >= 1 && v.copies <= 20 }
export const PRINTING_BINARY_CHANNEL = 'metabase:printing:read' as const
export const PRINTING_POLICY = 'printing.self' as const
export function isPrintEmpty(value:unknown):value is Record<string,never>{return object(value)&&Object.keys(value).length===0}
