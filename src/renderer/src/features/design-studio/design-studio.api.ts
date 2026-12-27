import { STUDIO_METHODS as M,isStudioScope,isStudioList,isStudioRevision,isStudioSave,isStudioPreview,isStudioBinary,type StudioScope,type StudioListRequest,type StudioRevisionRequest,type StudioSaveRequest,type StudioPreviewRequest,type StudioBinaryRequest,type StudioTemplateSummary,type StudioTemplateDetail,type StudioPreviewRef,type StudioAssetPickResult } from '../../../../shared/contracts/design-studio/design-studio'
import { studioObject,studioId,isStudioLayout,isStudioAssetMeta,studioReferencedAssets } from '../../../../shared/contracts/design-studio/design-validation'
import { STUDIO_LIMITS,STUDIO_FONTS,STUDIO_PAPERS } from '../../../../shared/contracts/design-studio/design-document'
import { STUDIO_CATALOG,STUDIO_FIELD_KEYS,studioSource,type StudioSourceDescriptor } from '../../../../shared/contracts/design-studio/design-catalog'
import { isPrintSettings } from '../../../../shared/contracts/printing/printing-template'
export type StudioMutationRequest=StudioRevisionRequest&{expectedVersion:number}
export interface StudioCatalogResult {sources:readonly StudioSourceDescriptor[];fields:typeof STUDIO_FIELD_KEYS;fonts:typeof STUDIO_FONTS;papers:typeof STUDIO_PAPERS;limits:typeof STUDIO_LIMITS;logoDataUrl?:string}
function invalid():never{throw new Error('INVALID_STUDIO_RESPONSE')}
const positive=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=1&&v<=1_000_000_000
export function isStudioSummary(v:unknown):v is StudioTemplateSummary {
 return studioObject(v)&&typeof v.documentType==='string'&&!!studioSource(v.documentType)&&isStudioRevision({legalEntityId:'11111111-1111-1111-1111-111111111111',branchId:'11111111-1111-1111-1111-111111111111',id:v.id,revision:v.revision})&&studioId(v.familyKey)&&typeof v.name==='string'&&v.name.trim()===v.name&&v.name.length>=1&&v.name.length<=100&&['DRAFT','ACTIVE','SUPERSEDED','ARCHIVED'].includes(String(v.status))&&typeof v.isDefault==='boolean'&&(!v.isDefault||v.status==='ACTIVE')&&positive(v.version)&&isPrintSettings(v.settings)&&typeof v.updatedAt==='string'&&Number.isFinite(Date.parse(v.updatedAt))
}
export function isStudioDetail(v:unknown):v is StudioTemplateDetail{
 if(!studioObject(v))return false
 const {layout,assets,assetHandle,...summary}=v
 if(!isStudioSummary(summary)||!isStudioLayout(layout)||!Array.isArray(assets)||assets.length>STUDIO_LIMITS.images||!assets.every(isStudioAssetMeta)||!studioId(assetHandle))return false
 const ids=new Set(assets.map(a=>a.id))
 return ids.size===assets.length&&assets.reduce((n,a)=>n+a.chars,0)<=STUDIO_LIMITS.assetChars&&[...studioReferencedAssets(layout)].every(id=>ids.has(id))&&Object.keys(layout.settings).every(k=>layout.settings[k as keyof typeof layout.settings]===summary.settings[k as keyof typeof summary.settings])
}
async function invoke(method:string,input:unknown){return window.api.rpc.invoke<unknown>(method,input)}
function checked<T>(value:unknown,guard:(v:unknown)=>v is T):T{return guard(value)?value:invalid()}
function ensure(valid:boolean){if(!valid)throw new Error('INVALID_STUDIO_REQUEST')}
function mutation(q:StudioMutationRequest){const {expectedVersion,...rest}=q;return isStudioRevision(rest)&&positive(expectedVersion)}
function previewRef(v:unknown):v is StudioPreviewRef{return studioObject(v)&&studioId(v.handle)&&positive(v.sizeBytes)&&v.sizeBytes<=24*1024*1024&&typeof v.expiresAt==='string'&&Number.isFinite(Date.parse(v.expiresAt))}
function assetPick(v:unknown):v is StudioAssetPickResult{return studioObject(v)&&studioId(v.handle)&&isStudioAssetMeta(v.asset)}
function checkIdentity(d:StudioTemplateDetail,q:StudioRevisionRequest){if(d.id!==q.id||d.revision!==q.revision)invalid();return d}
export const studioApi={
 async catalog(q:StudioScope):Promise<StudioCatalogResult>{
  ensure(isStudioScope(q));const r=await invoke(M.CATALOG,q)
  if(!studioObject(r)||!Array.isArray(r.sources)||r.sources.length>STUDIO_CATALOG.length)invalid()
  const types=new Set<string>()
  for(const x of r.sources){if(!studioObject(x)||typeof x.type!=='string'||!studioSource(x.type)||types.has(x.type))invalid();types.add(x.type)}
  const logo=r.logoDataUrl
  if(logo!==undefined&&(typeof logo!=='string'||logo.length>180000||!/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(logo)))invalid()
  return {sources:STUDIO_CATALOG.filter(x=>types.has(x.type)),fields:STUDIO_FIELD_KEYS,fonts:STUDIO_FONTS,papers:STUDIO_PAPERS,limits:STUDIO_LIMITS,...(typeof logo==='string'?{logoDataUrl:logo}:{})}
 },
 async list(q:StudioListRequest):Promise<StudioTemplateSummary[]>{
  ensure(isStudioList(q));const r=await invoke(M.LIST,q)
  if(!Array.isArray(r)||r.length>150||!r.every(isStudioSummary)||r.some(x=>x.documentType!==q.documentType)||new Set(r.map(x=>x.id)).size!==r.length)invalid()
  return r
 },
 async get(q:StudioRevisionRequest){ensure(isStudioRevision(q));return checkIdentity(checked(await invoke(M.GET,q),isStudioDetail),q)},
 async save(q:StudioSaveRequest){ensure(isStudioSave(q));const r=checked(await invoke(M.SAVE,q),isStudioDetail);if(r.documentType!==q.documentType||r.status!=='DRAFT')invalid();return r},
 async publish(q:StudioMutationRequest){ensure(mutation(q));const r=checked(await invoke(M.PUBLISH,q),isStudioSummary);if(r.id!==q.id||r.revision!==q.revision||r.status!=='ACTIVE')invalid();return r},
 async archive(q:StudioMutationRequest){ensure(mutation(q));const r=checked(await invoke(M.ARCHIVE,q),isStudioSummary);if(r.id!==q.id||r.revision!==q.revision||r.status!=='ARCHIVED')invalid();return r},
 async makeDefault(q:StudioMutationRequest){ensure(mutation(q));const r=checked(await invoke(M.DEFAULT,q),isStudioSummary);if(r.id!==q.id||r.revision!==q.revision||!r.isDefault)invalid();return r},
 async duplicate(q:StudioMutationRequest){ensure(mutation(q));const r=checked(await invoke(M.DUPLICATE,q),isStudioDetail);if(r.id===q.id||r.status!=='DRAFT')invalid();return r},
 async import(q:StudioListRequest){ensure(isStudioList(q));const v=await invoke(M.IMPORT,q);if(v===null)return null;const r=checked(v,isStudioDetail);if(r.documentType!==q.documentType||r.status!=='DRAFT')invalid();return r},
 async export(q:StudioRevisionRequest):Promise<'SAVED'|'CANCELLED'>{ensure(isStudioRevision(q));const v=await invoke(M.EXPORT,q);if(!studioObject(v)||(v.status!=='SAVED'&&v.status!=='CANCELLED'))invalid();return v.status},
 async assetPick(q:StudioScope){ensure(isStudioScope(q));const r=await invoke(M.ASSET_PICK,q);return r===null?null:checked(r,assetPick)},
 async preview(q:StudioPreviewRequest){ensure(isStudioPreview(q));return checked(await invoke(M.PREVIEW,q),previewRef)},
 async release(q:StudioScope,handle:string){ensure(isStudioScope(q)&&studioId(handle));await invoke(M.RELEASE,{...q,handle})},
 async read(q:StudioBinaryRequest){ensure(isStudioBinary(q));return window.api.designStudio.read(q)}
}
