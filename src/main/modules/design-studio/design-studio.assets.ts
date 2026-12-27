import { randomBytes } from 'node:crypto'
import { dialog,nativeImage } from 'electron'
import { open,lstat } from 'node:fs/promises'
import { RpcFault,type RpcContext } from '../../platform/ipc/rpc-router'
import { printParent } from '../printing/printing.printer.service'
import { STUDIO_LIMITS as L,type StudioAsset,type StudioAssetMeta,type StudioProject,type StudioLayout } from '../../../shared/contracts/design-studio/design-document'
import { isStudioProject,studioReferencedAssets } from '../../../shared/contracts/design-studio/design-validation'
import type { StudioScope,StudioAssetPickResult } from '../../../shared/contracts/design-studio/design-studio'
import { authorizeStudio,type StudioActor } from './design-studio.access'
import { studioRasterSize,verifyStudioProjectImages } from './design-studio.template'
type Owner={senderId:number;userId:string;tenantId:string;deviceId:string;sessionId:string;legalEntityId:string;branchId:string}
type AssetEntry={owner:Owner;assets:readonly StudioAsset[];expires:number;size:number}
const cache=new Map<string,AssetEntry>()
const TTL=20*60_000,MAX_BYTES=24*1024*1024,MAX_HANDLES=64,MAX_IMAGE_FILE=12*1024*1024
const token=()=>randomBytes(24).toString('hex')
function owner(ctx:RpcContext,actor:StudioActor,scope:StudioScope):Owner{return {senderId:ctx.senderId,userId:actor.userId,tenantId:actor.tenantId,deviceId:actor.deviceId,sessionId:actor.sessionId,legalEntityId:scope.legalEntityId,branchId:scope.branchId}}
function same(a:Owner,b:Owner):boolean{return a.senderId===b.senderId&&a.userId===b.userId&&a.tenantId===b.tenantId&&a.deviceId===b.deviceId&&a.sessionId===b.sessionId&&a.legalEntityId===b.legalEntityId&&a.branchId===b.branchId}
function sweep(){const now=Date.now();for(const [id,e] of cache)if(e.expires<=now)cache.delete(id)}
const timer=setInterval(sweep,60_000);timer.unref()
export function clearStudioAssets(senderId?:number){for(const [id,e] of cache)if(senderId===undefined||e.owner.senderId===senderId)cache.delete(id)}
export const assetMeta=({id,mime,width,height,chars}:StudioAsset):StudioAssetMeta=>({id,mime,width,height,chars})
/** Cache immutable, normalized assets; the renderer sees only metadata + opaque handles. */
export function cacheStudioAssets(ctx:RpcContext,actor:StudioActor,scope:StudioScope,assets:readonly StudioAsset[]):string{
  sweep()
  const size=assets.reduce((n,a)=>n+a.chars,0)
  if(size>L.assetChars||assets.length>L.images||cache.size>=MAX_HANDLES||size+[...cache.values()].reduce((s,e)=>s+e.size,0)>MAX_BYTES)throw new RpcFault('BUSY')
  const handle=token();cache.set(handle,{owner:owner(ctx,actor,scope),assets:assets.map(a=>Object.freeze({...a})),expires:Date.now()+TTL,size});return handle
}
function getEntry(ctx:RpcContext,actor:StudioActor,scope:StudioScope,handle:string){
  sweep();const e=cache.get(handle)
  if(!e||!same(e.owner,owner(ctx,actor,scope)))throw new RpcFault('ACCESS_DENIED')
  return e
}
export function readStudioAsset(ctx:RpcContext,actor:StudioActor,scope:StudioScope,handle:string,id:string):Uint8Array{
  const a=getEntry(ctx,actor,scope,handle).assets.find(x=>x.id===id)
  if(!a)throw new RpcFault('ACCESS_DENIED')
  return Uint8Array.from(Buffer.from(a.dataUrl.slice(a.dataUrl.indexOf(',')+1),'base64'))
}
export function releaseStudioAsset(ctx:RpcContext,actor:StudioActor,scope:StudioScope,handle:string):boolean{
  sweep();const e=cache.get(handle);if(!e||!same(e.owner,owner(ctx,actor,scope)))return false
  return cache.delete(handle)
}
export function assembleStudioProject(ctx:RpcContext,actor:StudioActor,scope:StudioScope,layout:StudioLayout,handles:readonly string[]):StudioProject{
  const needed=studioReferencedAssets(layout),byId=new Map<string,StudioAsset>()
  for(const h of handles)for(const a of getEntry(ctx,actor,scope,h).assets){
    if(!needed.has(a.id))continue
    const previous=byId.get(a.id);if(previous&&previous.dataUrl!==a.dataUrl)throw new RpcFault('CONFLICT')
    byId.set(a.id,a)
  }
  const project={layout,assets:[...byId.values()].sort((a,b)=>a.id.localeCompare(b.id))}
  if(!isStudioProject(project))throw new RpcFault('INVALID_PAYLOAD')
  // All cache entries originate from verified imports, persisted templates or the native picker.
  return project
}
/** Bounded file read. No paths come from renderer IPC. */
export async function readStudioFile(path:string,maxBytes:number):Promise<Buffer>{
  const initial=await lstat(path)
  if(!initial.isFile()||initial.isSymbolicLink()||initial.size<1||initial.size>maxBytes)throw new RpcFault('INVALID_PAYLOAD')
  const file=await open(path,'r')
  try{
    const stat=await file.stat()
    if(!stat.isFile()||stat.size!==initial.size||stat.dev!==initial.dev||stat.ino!==initial.ino)throw new RpcFault('CONFLICT')
    const bytes=Buffer.alloc(stat.size)
    let offset=0
    while(offset<bytes.length){const r=await file.read(bytes,offset,bytes.length-offset,offset);if(!r.bytesRead)throw new RpcFault('CONFLICT');offset+=r.bytesRead}
    const after=await file.stat()
    if(after.size!==stat.size||after.mtimeMs!==stat.mtimeMs)throw new RpcFault('CONFLICT')
    return bytes
  }finally{await file.close()}
}
export function normalizeStudioImage(bytes:Buffer):StudioAsset{
  if(bytes.length>MAX_IMAGE_FILE)throw new RpcFault('INVALID_PAYLOAD')
  const mime:StudioAsset['mime']=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'image/png':'image/jpeg'
  const size=studioRasterSize(bytes,mime)
  if(size.width<1||size.height<1||size.width>8000||size.height>8000||size.width*size.height>L.imagePixels)throw new RpcFault('INVALID_PAYLOAD')
  const img=nativeImage.createFromBuffer(bytes),decoded=img.getSize()
  if(img.isEmpty()||decoded.width!==size.width||decoded.height!==size.height)throw new RpcFault('INVALID_PAYLOAD')
  let scale=Math.min(1,1600/Math.max(size.width,size.height))
  for(let attempt=0;attempt<10;attempt++,scale*=.75){
    const width=Math.max(1,Math.round(size.width*scale)),height=Math.max(1,Math.round(size.height*scale))
    const resized=width===size.width&&height===size.height?img:img.resize({width,height,quality:'best'})
    const encoded=mime==='image/png'?resized.toPNG():resized.toJPEG(86)
    const dataUrl='data:'+mime+';base64,'+encoded.toString('base64')
    if(dataUrl.length<=L.assetChars){
      const asset:StudioAsset={id:'img-'+token(),mime,width,height,chars:dataUrl.length,dataUrl}
      return asset
    }
  }
  throw new RpcFault('INVALID_PAYLOAD')
}
const dialogs=new Set<number>()
export async function pickStudioAsset(ctx:RpcContext,scope:StudioScope):Promise<StudioAssetPickResult|null>{
  await authorizeStudio(ctx,scope)
  if(dialogs.has(ctx.senderId))throw new RpcFault('BUSY');dialogs.add(ctx.senderId)
  try{
    const pick=await dialog.showOpenDialog(printParent(ctx),{properties:['openFile'],filters:[{name:'PNG / JPEG',extensions:['png','jpg','jpeg']}]})
    if(pick.canceled||pick.filePaths.length!==1)return null
    const actor=await authorizeStudio(ctx,scope)
    const asset=normalizeStudioImage(await readStudioFile(pick.filePaths[0]!,MAX_IMAGE_FILE))
    return {handle:cacheStudioAssets(ctx,actor,scope,[asset]),asset:assetMeta(asset)}
  }finally{dialogs.delete(ctx.senderId)}
}
export {verifyStudioProjectImages}
