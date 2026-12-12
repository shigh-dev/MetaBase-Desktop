import { app, nativeImage } from 'electron'
import { createHash } from 'node:crypto'
import { open, lstat, realpath } from 'node:fs/promises'
import { join, resolve, relative, isAbsolute, sep } from 'node:path'
import { connectDatabase } from '../../database/client'
import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import type { PrintSource } from '../../../shared/contracts/printing/printing'
import type { PrintBranding } from '../../../shared/contracts/printing/printing-document'
import { printingActor } from './printing.security'

async function loadLogo(tenantId:string,deviceId:string,entityId:string,branchId:string,id:string):Promise<string|undefined>{
  const db=await connectDatabase()
  const asset=await db.mediaAsset.findFirst({where:{id,tenantId,kind:'IMAGE',status:'READY',deletedAt:null,archivedAt:null,OR:[{legalEntityId:null},{legalEntityId:entityId}],AND:[{OR:[{branchId:null},{branchId}]}]},select:{sha256:true,mimeType:true,width:true,height:true,storageLocations:{where:{deviceId,backend:'LOCAL_DEVICE',status:'AVAILABLE',mediaVariantId:null},select:{storageKey:true,sizeBytes:true,contentSha256:true},take:2}}})
  if(!asset?.sha256||!['image/png','image/jpeg'].includes(asset.mimeType??'')||asset.storageLocations.length!==1)return
  if(!asset.width||!asset.height||asset.width<1||asset.height<1||asset.width*asset.height>12_000_000)return
  const s=asset.storageLocations[0]
  if(!s||!s.contentSha256||s.contentSha256!==asset.sha256||!s.sizeBytes||s.sizeBytes>2_000_000n||s.sizeBytes<=0n)return
  const key=s.storageKey.replace(/\\/g,'/')
  if(!/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_.-]+)+$/.test(key)||key.split('/').some(x=>x==='.'||x==='..'))return
  try{
    const root=await realpath(join(app.getPath('userData'),'media'))
    const path=resolve(root,key), actual=await realpath(path), rel=relative(root,actual)
    if(!rel||isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep)||actual!==path)return
    const st=await lstat(path);if(!st.isFile()||st.isSymbolicLink()||BigInt(st.size)!==s.sizeBytes)return
    const f=await open(path,'r');let bytes:Buffer
    try{const info=await f.stat();if(!info.isFile()||info.size!==st.size)return;bytes=Buffer.alloc(info.size);const r=await f.read(bytes,0,bytes.length,0);if(r.bytesRead!==bytes.length)return}finally{await f.close()}
    if(createHash('sha256').update(bytes).digest('hex')!==asset.sha256)return
    const image=nativeImage.createFromBuffer(bytes);if(image.isEmpty())return
    const size=image.getSize();if(size.width<1||size.height<1||size.width*size.height>12_000_000)return
    const scale=Math.min(1,320/Math.max(size.width,size.height));const png=image.resize({width:Math.max(1,Math.round(size.width*scale)),height:Math.max(1,Math.round(size.height*scale))}).toPNG()
    const url='data:image/png;base64,'+png.toString('base64');return url.length<=180000?url:undefined
  }catch{return undefined}
}
export async function resolvePrintBranding(ctx:RpcContext,source:PrintSource):Promise<PrintBranding>{
  const actor=await printingActor(ctx),db=await connectDatabase()
  const branch=await db.branch.findFirst({where:{tenantId:actor.tenantId,id:source.branchId,legalEntityId:source.legalEntityId,status:'ACTIVE',archivedAt:null,legalEntity:{status:'ACTIVE',archivedAt:null}},select:{name:true,branchProfile:{select:{displayName:true,publicPhone:true,publicEmail:true,logoMediaAssetId:true,archivedAt:true,addresses:{where:{status:'ACTIVE',archivedAt:null},orderBy:[{isPrimary:'desc'},{sortOrder:'asc'}],take:1,select:{addressLine1:true,city:true,province:true}}}},legalEntity:{select:{name:true,businessProfile:{select:{displayName:true,publicPhone:true,publicEmail:true,logoMediaAssetId:true,archivedAt:true,addresses:{where:{status:'ACTIVE',archivedAt:null},orderBy:[{isPrimary:'desc'},{sortOrder:'asc'}],take:1,select:{addressLine1:true,city:true,province:true}}}}}}}})
  if(!branch)throw new RpcFault('ACCESS_DENIED')
  const bp=branch.branchProfile?.archivedAt?null:branch.branchProfile, ep=branch.legalEntity.businessProfile?.archivedAt?null:branch.legalEntity.businessProfile
  const address=bp?.addresses[0]??ep?.addresses[0], logo=bp?.logoMediaAssetId??ep?.logoMediaAssetId
  const name=ep?.displayName||branch.legalEntity.name
  const lines=[bp?.displayName||branch.name,address?[address.addressLine1,address.city,address.province].filter(Boolean).join(' · '):null,bp?.publicPhone||ep?.publicPhone,bp?.publicEmail||ep?.publicEmail].filter((s):s is string=>!!s&&s!==name).map(s=>s.slice(0,500))
  const logoDataUrl=logo?await loadLogo(actor.tenantId,actor.deviceId,source.legalEntityId,source.branchId,logo):undefined
  return {name,lines,...(logoDataUrl?{logoDataUrl}:{})}
}
