import type { StudioAssetMeta, StudioLayout } from './design-document'
import { isStudioLayout, studioBytes, studioExact, studioId, studioObject } from './design-validation'
import { studioSource } from './design-catalog'
import { isPrintSource, type PrintSource } from '../printing/printing'
import type { PrintTemplateChoice } from '../printing/printing-template'
export const STUDIO_METHODS = {
  LIST:'design-studio.list', GET:'design-studio.get', SAVE:'design-studio.save', PUBLISH:'design-studio.publish',
  ARCHIVE:'design-studio.archive', DEFAULT:'design-studio.default', DUPLICATE:'design-studio.duplicate',
  IMPORT:'design-studio.import', EXPORT:'design-studio.export', ASSET_PICK:'design-studio.asset-pick',
  PREVIEW:'design-studio.preview', RELEASE:'design-studio.release', CATALOG:'design-studio.catalog'
} as const
export const STUDIO_PERMISSIONS = { ACCESS:'design-studio.rpc.access', MANAGE:'design-studio.templates.manage' } as const
export const STUDIO_BINARY_CHANNEL='metabase:design-studio:read' as const
export type StudioScope={legalEntityId:string;branchId:string}
export interface StudioListRequest extends StudioScope {documentType:string}
export interface StudioRevisionRequest extends StudioScope {id:string;revision:number}
export interface StudioTemplateSummary {
  id:string;revision:number;familyKey:string;name:string;documentType:string;status:'DRAFT'|'ACTIVE'|'SUPERSEDED'|'ARCHIVED';isDefault:boolean;version:number;settings:StudioLayout['settings'];updatedAt:string
}
export interface StudioTemplateDetail extends StudioTemplateSummary {layout:StudioLayout;assets:readonly StudioAssetMeta[];assetHandle:string}
export interface StudioSaveRequest extends StudioListRequest {name:string;layout:StudioLayout;assetHandles:readonly string[];previous:StudioRevisionRequest|null;expectedVersion:number|null}
export interface StudioPreviewRequest extends StudioScope {documentType:string;layout:StudioLayout;assetHandles:readonly string[];source:PrintSource|null}
export interface StudioBinaryRequest extends StudioScope {kind:'asset'|'pdf';handle:string;assetId?:string}
export interface StudioPreviewRef {handle:string;sizeBytes:number;expiresAt:string}
export interface StudioAssetPickResult {handle:string;asset:StudioAssetMeta}
export interface StudioSavedResult extends StudioTemplateDetail {}
export interface StudioPrintTemplates {templates:readonly StudioTemplateSummary[];selected:PrintTemplateChoice|null}
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const number=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=1&&v<=1_000_000_000
const name=(v:unknown):v is string=>typeof v==='string'&&v.trim()===v&&v.length>=1&&v.length<=100&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(v)
const scope=(v:Record<string,unknown>)=>uuid(v.legalEntityId)&&uuid(v.branchId)
const handles=(v:unknown):v is string[]=>Array.isArray(v)&&v.length<=8&&v.every(studioId)&&new Set(v).size===v.length
const type=(v:unknown):v is string=>typeof v==='string'&&!!studioSource(v)
export function isStudioScope(v:unknown):v is StudioScope{return studioExact(v,['legalEntityId','branchId'])&&scope(v)}
export function isStudioList(v:unknown):v is StudioListRequest{return studioExact(v,['legalEntityId','branchId','documentType'])&&scope(v)&&type(v.documentType)}
export function isStudioRevision(v:unknown):v is StudioRevisionRequest{return studioExact(v,['legalEntityId','branchId','id','revision'])&&scope(v)&&uuid(v.id)&&number(v.revision)}
export function isStudioSave(v:unknown):v is StudioSaveRequest{
 return studioExact(v,['legalEntityId','branchId','documentType','name','layout','assetHandles','previous','expectedVersion'])&&scope(v)&&type(v.documentType)&&name(v.name)&&isStudioLayout(v.layout)&&handles(v.assetHandles)&&((v.previous===null&&v.expectedVersion===null)||(isStudioRevision(v.previous)&&v.previous.legalEntityId===v.legalEntityId&&v.previous.branchId===v.branchId&&number(v.expectedVersion)))&&studioBytes(v)<56_000
}
export function isStudioPreview(v:unknown):v is StudioPreviewRequest{
 return studioExact(v,['legalEntityId','branchId','documentType','layout','assetHandles','source'])&&scope(v)&&type(v.documentType)&&isStudioLayout(v.layout)&&handles(v.assetHandles)&&(v.source===null||(isPrintSource(v.source)&&v.source.legalEntityId===v.legalEntityId&&v.source.branchId===v.branchId&&v.source.documentType===v.documentType))&&studioBytes(v)<56_000
}
export function isStudioBinary(v:unknown):v is StudioBinaryRequest {
 if(!studioObject(v)||!scope(v)||!studioId(v.handle))return false
 return v.kind==='pdf'?studioExact(v,['legalEntityId','branchId','kind','handle']):v.kind==='asset'&&studioExact(v,['legalEntityId','branchId','kind','handle','assetId'])&&studioId(v.assetId)
}
