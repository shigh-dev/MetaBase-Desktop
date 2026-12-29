import { randomBytes } from 'node:crypto'
import { RpcFault,type RpcContext } from '../../platform/ipc/rpc-router'
import type { StudioPreviewRequest,StudioPreviewRef,StudioScope } from '../../../shared/contracts/design-studio/design-studio'
import type { PrintSource } from '../../../shared/contracts/printing/printing'
import { sampleStudioDocument } from '../../../shared/contracts/design-studio/design-defaults'
import { authorizeStudio,type StudioActor } from './design-studio.access'
import { assembleStudioProject } from './design-studio.assets'
import { renderStudioDocument } from './design-studio.render'
import { generatePrintPdf,MAX_PDF_BYTES } from '../printing/printing.pdf.service'
import { resolvePrintBranding } from '../printing/printing.branding.service'
import { getPrintProvider } from '../printing/printing.providers'
import { authorizeInvoiceBalanceAccess } from '../printing/printing.invoice-balances'
type Preview={senderId:number;actor:StudioActor;scope:StudioScope;source:PrintSource|null;requiresPartyFinancialAccess:boolean;bytes:Buffer;expires:number}
const previews=new Map<string,Preview>()
const TTL=5*60_000,MAX_TOTAL=48*1024*1024
let busy=false
function sweep(){for(const [k,v] of previews)if(v.expires<=Date.now())previews.delete(k)}
const timer=setInterval(sweep,30_000);timer.unref()
export function clearStudioPreviews(senderId?:number){for(const [k,v] of previews)if(senderId===undefined||v.senderId===senderId)previews.delete(k)}
const same=(p:Preview,ctx:RpcContext,a:StudioActor,s:StudioScope)=>p.senderId===ctx.senderId&&p.actor.userId===a.userId&&p.actor.tenantId===a.tenantId&&p.actor.deviceId===a.deviceId&&p.actor.sessionId===a.sessionId&&p.actor.membershipId===a.membershipId&&p.scope.legalEntityId===s.legalEntityId&&p.scope.branchId===s.branchId
export async function createStudioPreview(ctx:RpcContext,q:StudioPreviewRequest):Promise<StudioPreviewRef>{
  if(busy)throw new RpcFault('BUSY');busy=true
  try{
    const actor=await authorizeStudio(ctx,q)
    const project=assembleStudioProject(ctx,actor,q,q.layout,q.assetHandles)
    const settings=project.layout.settings
    const provider=q.source?getPrintProvider(q.source.documentType):null
    const base=q.source&&provider?await provider.load(ctx,q.source,settings):sampleStudioDocument(q.documentType,settings.locale)
    const branding=await resolvePrintBranding(ctx,q.source??q)
    const doc={...base,branding:q.source?branding:{...base.branding,...(branding.logoDataUrl?{logoDataUrl:branding.logoDataUrl}:{})}}
    const bytes=await generatePrintPdf(renderStudioDocument(doc,project,settings),settings)
    const current=await authorizeStudio(ctx,q)
    if(current.sessionId!==actor.sessionId)throw new RpcFault('ACCESS_DENIED')
    if(q.source&&provider){
      await provider.authorize(ctx,q.source)
      if(doc.requiresPartyFinancialAccess)await authorizeInvoiceBalanceAccess(ctx,q.source)
    }
    sweep();clearStudioPreviews(ctx.senderId)
    if(bytes.length>MAX_PDF_BYTES||previews.size>=4||bytes.length+[...previews.values()].reduce((n,e)=>n+e.bytes.length,0)>MAX_TOTAL)throw new RpcFault('BUSY')
    const handle=randomBytes(24).toString('hex'),expires=Date.now()+TTL
    previews.set(handle,{senderId:ctx.senderId,actor:current,scope:{legalEntityId:q.legalEntityId,branchId:q.branchId},source:q.source?structuredClone(q.source):null,requiresPartyFinancialAccess:doc.requiresPartyFinancialAccess===true,bytes,expires})
    return {handle,sizeBytes:bytes.length,expiresAt:new Date(expires).toISOString()}
  }finally{busy=false}
}
export async function readStudioPreview(ctx:RpcContext,a:StudioActor,s:StudioScope,handle:string):Promise<Uint8Array>{
  sweep();const p=previews.get(handle)
  if(!p||!same(p,ctx,a,s))throw new RpcFault('ACCESS_DENIED')
  if(p.source){
    await getPrintProvider(p.source.documentType).authorize(ctx,p.source)
    if(p.requiresPartyFinancialAccess)await authorizeInvoiceBalanceAccess(ctx,p.source)
  }
  if(previews.get(handle)!==p||p.expires<=Date.now())throw new RpcFault('ACCESS_DENIED')
  return Uint8Array.from(p.bytes)
}
export function releaseStudioPreview(ctx:RpcContext,a:StudioActor,s:StudioScope,handle:string):boolean{
  sweep();const p=previews.get(handle);return !!p&&same(p,ctx,a,s)&&previews.delete(handle)
}
