import { createHash } from 'node:crypto'
import { nativeImage } from 'electron'
import { connectDatabase } from '../../database/client'
import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import { printingActor } from '../printing/printing.security'
import type { PrintSource } from '../../../shared/contracts/printing/printing'
import { BUILTIN_PRINT_SNAPSHOT, type PrintSettings, type PrintTemplateChoice, type PrintTemplateSnapshot } from '../../../shared/contracts/printing/printing-template'
import type { StudioProject } from '../../../shared/contracts/design-studio/design-document'
import { isStudioProject } from '../../../shared/contracts/design-studio/design-validation'
export const STUDIO_RENDERER_VERSION='metabase-studio-v1'
export const studioPaperDb=(p:PrintSettings['paper'])=>p==='Letter'?'LETTER' as const:p==='Legal'?'LEGAL' as const:p==='80mm'?'RECEIPT_80MM' as const:p==='58mm'?'RECEIPT_58MM' as const:p
/** Hash the semantic JSON regardless of database object-key ordering. Validate before use. */
export function studioProjectHash(project:StudioProject):string{
  if(!isStudioProject(project))throw new RpcFault('INVALID_PAYLOAD')
  const canonical=(v:unknown):string=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':v!==null&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical((v as Record<string,unknown>)[k])).join(',')+'}':JSON.stringify(v)
  return createHash('sha256').update(canonical(project)).digest('hex')
}
/** Inspect true raster dimensions before invoking the native decoder. */
export function studioRasterSize(bytes:Buffer,mime:'image/png'|'image/jpeg'):{width:number;height:number}{
  const invalid=():never=>{throw new RpcFault('INVALID_PAYLOAD')}
  if(mime==='image/png'){
    if(bytes.length<33||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||bytes.readUInt32BE(8)!==13||bytes.toString('ascii',12,16)!=='IHDR')return invalid()
    return {width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)}
  }
  if(bytes.length<4||bytes[0]!==255||bytes[1]!==216)return invalid()
  let i=2
  while(i<bytes.length){
    if(bytes[i++]!==255)return invalid()
    while(bytes[i]===255)i++
    const marker=bytes[i++]
    if(marker===undefined||marker===0||marker===0xd9||marker===0xda||i+2>bytes.length)return invalid()
    const len=bytes.readUInt16BE(i)
    if(len<2||i+len>bytes.length)return invalid()
    if([0xc0,0xc1,0xc2].includes(marker)){
      if(len<8)return invalid()
      return {width:bytes.readUInt16BE(i+5),height:bytes.readUInt16BE(i+3)}
    }
    i+=len
  }
  return invalid()
}
export function verifyStudioProjectImages(project:StudioProject):void {
  if(!isStudioProject(project))throw new RpcFault('INVALID_PAYLOAD')
  for(const asset of project.assets){
    const raw=asset.dataUrl.slice(asset.dataUrl.indexOf(',')+1),bytes=Buffer.from(raw,'base64')
    if(bytes.toString('base64')!==raw)throw new RpcFault('INVALID_PAYLOAD')
    const header=studioRasterSize(bytes,asset.mime)
    if(header.width!==asset.width||header.height!==asset.height)throw new RpcFault('INVALID_PAYLOAD')
    const img=nativeImage.createFromBuffer(bytes),size=img.getSize()
    if(img.isEmpty()||size.width!==asset.width||size.height!==asset.height)throw new RpcFault('INVALID_PAYLOAD')
  }
}
export interface ResolvedStudioTemplate {
  snapshot:PrintTemplateSnapshot;project:StudioProject|null;settings:PrintSettings;allowExport:boolean;allowReprint:boolean
}
const builtin=(settings:PrintSettings):ResolvedStudioTemplate=>({snapshot:BUILTIN_PRINT_SNAPSHOT,project:null,settings,allowExport:true,allowReprint:true})
/** Only active, branch-scoped, compiled studio templates can be used; legacy DB templates are not interpreted. */
export async function resolveStudioTemplate(ctx:RpcContext,source:PrintSource,settings:PrintSettings,choice?:PrintTemplateChoice):Promise<ResolvedStudioTemplate>{
  if(choice?.id===BUILTIN_PRINT_SNAPSHOT.id)return builtin(settings)
  const actor=await printingActor(ctx),db=await connectDatabase(),now=new Date()
  const where={tenantId:actor.tenantId,legalEntityId:source.legalEntityId,branchId:source.branchId,scope:'BRANCH' as const,
    documentType:source.documentType,renderFormat:'PDF' as const,engine:'STRUCTURED_LAYOUT' as const,status:'ACTIVE' as const,
    rendererVersion:STUDIO_RENDERER_VERSION,archivedAt:null,allowOfflineRendering:true,requiresApproval:false,
    AND:[{OR:[{effectiveFrom:null},{effectiveFrom:{lte:now}}]},{OR:[{effectiveUntil:null},{effectiveUntil:{gt:now}}]}],
    // Explicit choices are language-independent; automatic defaults remain locale-specific.
    ...(choice?{id:choice.id,revision:choice.revision}:{isDefault:true,locale:settings.locale,paperType:studioPaperDb(settings.paper)})}
  const rows=await db.documentTemplate.findMany({where,select:{id:true,revision:true,templateKey:true,name:true,locale:true,layoutSchema:true,contentHash:true,allowExport:true,allowReprint:true},take:9})
  if(rows.length>8)throw new RpcFault('CONFLICT')
  const eligible:ResolvedStudioTemplate[]=[]
  for(const row of rows){
    const project=row.layoutSchema
    if(!isStudioProject(project)||row.contentHash!==studioProjectHash(project)||row.locale!==project.layout.settings.locale)throw new RpcFault('CONFLICT')
    if(project.layout.settings.paper!==settings.paper||project.layout.settings.orientation!==settings.orientation||(!choice&&project.layout.settings.locale!==settings.locale))continue
    verifyStudioProjectImages(project)
    eligible.push({snapshot:{id:row.id,key:row.templateKey,name:row.name,revision:row.revision,contentHash:row.contentHash},project,settings:{...settings},allowExport:row.allowExport,allowReprint:row.allowReprint})
  }
  if(eligible.length===1)return eligible[0]!
  if(eligible.length>1||choice)throw new RpcFault('CONFLICT')
  return builtin(settings)
}
