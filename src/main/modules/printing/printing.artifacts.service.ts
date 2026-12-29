import { createHash, randomBytes } from 'node:crypto'
import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import type { PrintSource } from '../../../shared/contracts/printing/printing'
import type { PrintArtifactRef } from '../../../shared/contracts/printing/printing-jobs'
import { BUILTIN_PRINT_SNAPSHOT, type PrintTemplateSnapshot, type PrintSettings } from '../../../shared/contracts/printing/printing-template'
import { printingActor } from './printing.security'
import { authorizeInvoiceBalanceAccess } from './printing.invoice-balances'
import { getPrintProvider } from './printing.providers'
export interface PrintArtifact extends PrintArtifactRef {
  readonly template:PrintTemplateSnapshot;readonly allowExport:boolean;readonly allowReprint:boolean;readonly requiresPartyFinancialAccess:boolean;
  readonly bytes:Buffer;readonly source:PrintSource;readonly settings:PrintSettings;readonly title:string;readonly senderId:number;readonly userId:string;readonly sessionId:string;readonly tenantId:string;readonly deviceId:string
}
const TTL=10*60*1000, MAX_TOTAL=64*1024*1024, MAX_ITEMS=6
const artifacts=new Map<string,PrintArtifact>()
const sweep=()=>{const now=Date.now();for(const [id,a] of artifacts)if(Date.parse(a.expiresAt)<=now)artifacts.delete(id)}
const timer=setInterval(sweep,30000);timer.unref()
export function clearPrintArtifacts(senderId?:number){for(const [id,a] of artifacts)if(senderId===undefined||a.senderId===senderId)artifacts.delete(id)}
export async function storePrintArtifact(ctx:RpcContext,source:PrintSource,settings:PrintSettings,title:string,bytes:Buffer,template:PrintTemplateSnapshot=BUILTIN_PRINT_SNAPSHOT,allowExport=true,allowReprint=true,requiresPartyFinancialAccess=false):Promise<PrintArtifactRef>{
  const actor=await printingActor(ctx);sweep()
  clearPrintArtifacts(ctx.senderId)
  if(artifacts.size>=MAX_ITEMS||[...artifacts.values()].reduce((n,a)=>n+a.sizeBytes,0)+bytes.length>MAX_TOTAL)throw new RpcFault('BUSY')
  const ref={template:Object.freeze({...template}),artifactId:randomBytes(32).toString('hex'),sizeBytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),expiresAt:new Date(Date.now()+TTL).toISOString()}
  artifacts.set(ref.artifactId,{...ref,bytes,source:structuredClone(source),settings:Object.freeze({...settings}),title,allowExport,allowReprint,requiresPartyFinancialAccess,senderId:ctx.senderId,userId:actor.userId,sessionId:actor.sessionId,tenantId:actor.tenantId,deviceId:actor.deviceId});return ref
}
export async function accessPrintArtifact(ctx:RpcContext,id:string,authorize=true):Promise<PrintArtifact>{
  sweep();const a=artifacts.get(id),p=ctx.principal
  if(!a||p.kind!=='session'||a.senderId!==ctx.senderId||a.sessionId!==p.sessionId||a.userId!==p.userId||a.tenantId!==p.tenantId||a.deviceId!==p.deviceId)throw new RpcFault('ACCESS_DENIED')
  await printingActor(ctx)
  if(authorize){
    await getPrintProvider(a.source.documentType).authorize(ctx,a.source)
    if(a.requiresPartyFinancialAccess)await authorizeInvoiceBalanceAccess(ctx,a.source)
  }
  if(artifacts.get(id)!==a||Date.parse(a.expiresAt)<=Date.now())throw new RpcFault('UNAVAILABLE')
  return a
}
export async function releasePrintArtifact(ctx:RpcContext,id:string):Promise<{released:boolean}>{
  try{const a=await accessPrintArtifact(ctx,id,false);artifacts.delete(a.artifactId);return {released:true}}catch{return {released:false}}
}
