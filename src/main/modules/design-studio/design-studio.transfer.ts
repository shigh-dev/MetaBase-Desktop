import { dialog } from 'electron'
import { randomUUID } from 'node:crypto'
import { writeFile,rename,rm } from 'node:fs/promises'
import { join,dirname } from 'node:path'
import { RpcFault,type RpcContext } from '../../platform/ipc/rpc-router'
import { printParent } from '../printing/printing.printer.service'
import { STUDIO_LIMITS,type StudioProject } from '../../../shared/contracts/design-studio/design-document'
import { isStudioProject,studioExact } from '../../../shared/contracts/design-studio/design-validation'
import { studioSource } from '../../../shared/contracts/design-studio/design-catalog'
import type { StudioListRequest,StudioRevisionRequest } from '../../../shared/contracts/design-studio/design-studio'
import { authorizeStudio } from './design-studio.access'
import { readStudioFile,cacheStudioAssets,releaseStudioAsset } from './design-studio.assets'
import { studioProjectHash,verifyStudioProjectImages } from './design-studio.template'
import { studioRepository } from './design-studio.repository'
const FILE_FORMAT='metabase-template-v1',MAX_FILE_BYTES=STUDIO_LIMITS.projectBytes+4096
const active=new Set<number>()
type PortableTemplate={format:typeof FILE_FORMAT;documentType:string;name:string;project:StudioProject;sha256:string}
function validName(v:unknown):v is string{return typeof v==='string'&&v.trim()===v&&v.length>=1&&v.length<=100&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(v)}
export function parseStudioTemplate(bytes:Buffer):PortableTemplate{
  if(bytes.length>MAX_FILE_BYTES)throw new RpcFault('INVALID_PAYLOAD')
  let data:unknown
  try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{throw new RpcFault('INVALID_PAYLOAD')}
  if(!studioExact(data,['format','documentType','name','project','sha256'])||data.format!==FILE_FORMAT||typeof data.documentType!=='string'||!studioSource(data.documentType)||!validName(data.name)||!isStudioProject(data.project)||typeof data.sha256!=='string'||data.sha256!==studioProjectHash(data.project))throw new RpcFault('INVALID_PAYLOAD')
  verifyStudioProjectImages(data.project)
  return {format:FILE_FORMAT,documentType:data.documentType,name:data.name,project:data.project,sha256:data.sha256}
}
export async function importStudioTemplate(ctx:RpcContext,s:StudioListRequest){
  await authorizeStudio(ctx,s)
  if(active.has(ctx.senderId))throw new RpcFault('BUSY');active.add(ctx.senderId)
  try{
    const result=await dialog.showOpenDialog(printParent(ctx),{properties:['openFile'],filters:[{name:'MetaBase template',extensions:['mbtemplate']}]})
    if(result.canceled||result.filePaths.length!==1)return null
    const doc=parseStudioTemplate(await readStudioFile(result.filePaths[0]!,MAX_FILE_BYTES))
    if(doc.documentType!==s.documentType)throw new RpcFault('INVALID_PAYLOAD')
    const actor=await authorizeStudio(ctx,s)
    const handle=cacheStudioAssets(ctx,actor,s,doc.project.assets)
    try{return {actor,handle,record:await studioRepository.import(actor,s,doc.name,doc.project)}}catch(error){releaseStudioAsset(ctx,actor,s,handle);throw error}
  }finally{active.delete(ctx.senderId)}
}
export async function exportStudioTemplate(ctx:RpcContext,s:StudioRevisionRequest):Promise<{status:'SAVED'|'CANCELLED'}>{
  const actor=await authorizeStudio(ctx,s)
  if(active.has(ctx.senderId))throw new RpcFault('BUSY');active.add(ctx.senderId)
  let temp:string|undefined
  try{
    const {summary,project}=await studioRepository.get(actor,s)
    const payload:PortableTemplate={format:FILE_FORMAT,documentType:summary.documentType,name:summary.name,project,sha256:studioProjectHash(project)}
    const bytes=Buffer.from(JSON.stringify(payload),'utf8')
    if(bytes.length>MAX_FILE_BYTES)throw new RpcFault('INVALID_PAYLOAD')
    const result=await dialog.showSaveDialog(printParent(ctx),{defaultPath:'MetaBase-template.mbtemplate',filters:[{name:'MetaBase template',extensions:['mbtemplate']}]})
    if(result.canceled||!result.filePath)return {status:'CANCELLED'}
    if(!/\.mbtemplate$/i.test(result.filePath))throw new RpcFault('INVALID_PAYLOAD')
    const current=await authorizeStudio(ctx,s)
    if(current.sessionId!==actor.sessionId)throw new RpcFault('ACCESS_DENIED')
    const latest=await studioRepository.get(current,s)
    if(latest.summary.version!==summary.version||studioProjectHash(latest.project)!==payload.sha256)throw new RpcFault('CONFLICT')
    temp=join(dirname(result.filePath),'.metabase-template-'+randomUUID()+'.tmp')
    await writeFile(temp,bytes,{flag:'wx',mode:0o600})
    await authorizeStudio(ctx,s)
    await rename(temp,result.filePath);temp=undefined
    return {status:'SAVED'}
  }finally{if(temp)await rm(temp,{force:true}).catch(()=>undefined);active.delete(ctx.senderId)}
}
