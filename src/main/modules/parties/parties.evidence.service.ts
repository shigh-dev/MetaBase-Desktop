import {nativeImage} from 'electron'
import {createHash,randomUUID} from 'node:crypto'
import {Prisma} from '../../../../generated/prisma/client'
import {connectDatabase} from '../../database/client'
import {RpcFault,type RpcContext} from '../../platform/ipc/rpc-router'
import {EVIDENCE_MAX_BYTES,type EvidenceDocumentRef,type EvidenceAdd,type EvidenceRead} from '../../../shared/contracts/party-evidence'
import {authorizeFinancialDocument,readFinancialDocument} from './parties.document-proof'
import {imageDimensions,checkDimensions} from '../user-profile/user-profile.media.service'
import {appendPaymentWorkflowAudit,paymentWorkflowDigest} from '../payments/payments.workflow.audit'
import type {Tx} from '../payments/payments.party-settlements.integrity'
const fail=():never=>{throw new RpcFault('CONFLICT')}
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex')
const opts={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:30000} as const
function image(base64:string,mime:string){
 const bytes=Buffer.from(base64,'base64')
 if(bytes.length<1||bytes.length>EVIDENCE_MAX_BYTES||bytes.toString('base64')!==base64||!(mime==='image/png'&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||mime==='image/jpeg'&&bytes[0]===255&&bytes[1]===216))throw new RpcFault('INVALID_PAYLOAD')
 const [w,h]=imageDimensions(bytes);checkDimensions(w,h)
 if(w*h>8000000)throw new RpcFault('INVALID_PAYLOAD')
 const decoded=nativeImage.createFromBuffer(bytes)
 if(decoded.isEmpty())throw new RpcFault('INVALID_PAYLOAD')
 const preview=decoded.resize({width:Math.min(decoded.getSize().width,1200)}).toJPEG(80)
 if(!preview.length||preview.length>2*1024*1024)throw new RpcFault('INVALID_PAYLOAD')
 return {bytes,preview}
}
const record=(x:{id:string;name:string;sha256:string;sizeBytes:number;mime:string;createdAt:Date})=>({id:x.id,name:x.name,sha256:x.sha256,sizeBytes:x.sizeBytes,mime:x.mime,createdAt:x.createdAt.toISOString()})
function where(actor:{tenantId:string},q:EvidenceDocumentRef){return {tenantId:actor.tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId,documentKind:q.kind,documentId:q.documentId}}
async function proof(tx:Tx,x:{id:string;tenantId:string;legalEntityId:string;branchId:string;documentKind:string;documentId:string;journalId:string;documentProof:string;sha256:string;sizeBytes:number;operationId:string;name:string;mime:string;actorId:string;deviceId:string;createdAt:Date}){
 const digest=paymentWorkflowDigest([x.id,x.tenantId,x.legalEntityId,x.branchId,x.documentKind,x.documentId,x.journalId,x.documentProof,x.sha256,x.sizeBytes,x.operationId,x.name,x.mime,x.actorId,x.deviceId,x.createdAt.toISOString()])
 const events=await tx.auditEvent.findMany({where:{tenantId:x.tenantId,legalEntityId:x.legalEntityId,branchId:x.branchId,resourceType:'PARTY_EVIDENCE',resourceId:x.id,actionCode:'PARTY_EVIDENCE_ADD',outcome:'SUCCESS',actorUserId:x.actorId,originDeviceId:x.deviceId,afterStateHash:paymentWorkflowDigest({version:1,status:'AVAILABLE',postingFingerprint:digest})},take:2})
 if(events.length!==1||!events[0].eventHash)return fail()
 return digest
}
export const partyEvidenceService={
 async list(ctx:RpcContext,q:EvidenceDocumentRef){
  const actor=await authorizeFinancialDocument(ctx,q),db=await connectDatabase()
  return db.$transaction(async tx=>{const d=await readFinancialDocument(tx,actor,q),rows=await tx.partyEvidence.findMany({where:where(actor,q),select:{id:true,tenantId:true,legalEntityId:true,branchId:true,documentKind:true,documentId:true,journalId:true,documentProof:true,sha256:true,sizeBytes:true,operationId:true,name:true,mime:true,actorId:true,deviceId:true,createdAt:true},orderBy:{createdAt:'desc'},take:21})
   if(rows.length>20)return fail()
   for(const r of rows){if(r.journalId!==d.journalId||r.documentProof!==d.proof)return fail();await proof(tx,r)}return rows.map(record)
  },opts)
 },
 async add(ctx:RpcContext,q:EvidenceAdd){
  const actor=await authorizeFinancialDocument(ctx,q,true),db=await connectDatabase(),{bytes}=image(q.base64,q.mime),sha256=hash(bytes)
  return db.$transaction(async tx=>{
   const d=await readFinancialDocument(tx,actor,q),w=where(actor,q),old=await tx.partyEvidence.findFirst({where:{tenantId:actor.tenantId,operationId:q.operationId}})
   if(old){if(old.actorId!==actor.userId||old.deviceId!==actor.deviceId||old.documentKind!==q.kind||old.documentId!==q.documentId||old.legalEntityId!==q.legalEntityId||old.branchId!==q.branchId||old.sha256!==sha256||old.journalId!==d.journalId||old.documentProof!==d.proof||old.name!==q.name||old.mime!==q.mime)return fail();await proof(tx,old);return record(old)}
   if(await tx.partyEvidence.count({where:w})>=20||await tx.partyEvidence.findFirst({where:{...w,sha256},select:{id:true}}))return fail()
   const x=await tx.partyEvidence.create({data:{...w,id:randomUUID(),journalId:d.journalId,documentProof:d.proof,operationId:q.operationId,name:q.name,mime:q.mime,sizeBytes:bytes.length,sha256,base64:q.base64,actorId:actor.userId,deviceId:actor.deviceId,createdAt:new Date()}})
   const digest=paymentWorkflowDigest([x.id,x.tenantId,x.legalEntityId,x.branchId,x.documentKind,x.documentId,x.journalId,x.documentProof,x.sha256,x.sizeBytes,x.operationId,x.name,x.mime,x.actorId,x.deviceId,x.createdAt.toISOString()])
   await appendPaymentWorkflowAudit(tx,actor,{...w,actionCode:'PARTY_EVIDENCE_ADD',resourceType:'PARTY_EVIDENCE',resourceId:x.id,beforeVersion:null,beforeStatus:null,afterVersion:1,afterStatus:'AVAILABLE',fields:['sha256','documentId'],postingFingerprint:digest})
   await proof(tx,x);return record(x)
  },opts)
 },
 async read(ctx:RpcContext,q:EvidenceRead){
  const actor=await authorizeFinancialDocument(ctx,q),db=await connectDatabase()
  return db.$transaction(async tx=>{const d=await readFinancialDocument(tx,actor,q),x=await tx.partyEvidence.findFirst({where:{...where(actor,q),id:q.evidenceId}})
   if(!x||x.journalId!==d.journalId||x.documentProof!==d.proof)return fail()
   await proof(tx,x);const {bytes,preview}=image(x.base64,x.mime)
   if(bytes.length!==x.sizeBytes||hash(bytes)!==x.sha256)return fail()
   return {...record(x),previewBase64:preview.toString('base64')}
  },opts)
 }
}
