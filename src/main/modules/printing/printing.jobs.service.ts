import { randomUUID } from 'node:crypto'
import { connectDatabase } from '../../database/client'
import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import type { PrintArtifact } from './printing.artifacts.service'
import type { PrintSubmission } from '../../../shared/contracts/printing/printing-jobs'
import { accessPrintArtifact } from './printing.artifacts.service'
import { dispatchPdf, listPrintPrinters } from './printing.printer.service'
let active=false
export async function submitPrintJob(ctx:RpcContext,a:PrintArtifact,deviceName:string,copies:number):Promise<PrintSubmission>{
  if(active)throw new RpcFault('BUSY')
  active=true
  try{
    if(!(await listPrintPrinters(ctx)).some(p=>p.deviceName===deviceName))throw new RpcFault('UNAVAILABLE')
    await accessPrintArtifact(ctx,a.artifactId)
    const db=await connectDatabase(),id=randomUUID(),docId=a.source.documentId??a.artifactId
    const paper=a.settings.paper==='Letter'?'LETTER':a.settings.paper==='Legal'?'LEGAL':a.settings.paper==='80mm'?'RECEIPT_80MM':a.settings.paper==='58mm'?'RECEIPT_58MM':a.settings.paper
    await db.$transaction(async tx=>{
      if(!a.allowReprint){
        if(!a.source.documentId||copies!==1)throw new RpcFault('ACCESS_DENIED')
        const previous=await tx.printJob.findFirst({where:{tenantId:a.tenantId,legalEntityId:a.source.legalEntityId,branchId:a.source.branchId,documentType:a.source.documentType,documentId:docId,type:{in:['PRINT','REPRINT']},status:{in:['PRINTING','COMPLETED','BLOCKED']}}})
        if(previous)throw new RpcFault('ACCESS_DENIED')
      }
      await tx.printJob.create({data:{id,tenantId:a.tenantId,legalEntityId:a.source.legalEntityId,branchId:a.source.branchId,jobKey:id,documentType:a.source.documentType,documentId:docId,status:'PRINTING',requestedById:a.userId,originDeviceId:a.deviceId,locale:a.settings.locale,textDirection:a.settings.direction==='rtl'?'RTL':'LTR',paperType:paper,requestedCopies:copies,printerKey:deviceName,printerNameSnapshot:deviceName,renderedArtifactHash:a.sha256,renderedSizeBytes:BigInt(a.sizeBytes),documentTemplateId:a.template.contentHash?a.template.id:undefined,templateKeySnapshot:a.template.key,templateRevisionSnapshot:a.template.revision,templateContentHashSnapshot:a.template.contentHash,allowRetry:false,totalAttemptCount:1,printingStartedAt:new Date()}})
      await tx.documentPrintHistory.create({data:{tenantId:a.tenantId,printJobId:id,attemptNumber:1,status:'DISPATCHING',documentTypeSnapshot:a.source.documentType,documentIdSnapshot:docId,templateKeySnapshot:a.template.key,templateRevisionSnapshot:a.template.revision,templateContentHashSnapshot:a.template.contentHash,renderFormatSnapshot:'PDF',localeSnapshot:a.settings.locale,renderedArtifactHash:a.sha256,requestedCopies:copies,printerKey:deviceName,requestedById:a.userId,originDeviceId:a.deviceId,dispatchStartedAt:new Date()}})
    })
    let submitted=false
    try{await dispatchPdf(ctx,a,deviceName,copies,()=>accessPrintArtifact(ctx,a.artifactId));submitted=true}catch{/* submission may have partially occurred; never retry automatically */}
    try{
      await db.$transaction(async tx=>{
        await tx.printJob.update({where:{id},data:submitted?{status:'PRINTING'}:{status:'BLOCKED',lastErrorCode:'PRINT_RESULT_UNKNOWN',blockedAt:new Date()}})
        await tx.documentPrintHistory.updateMany({where:{tenantId:a.tenantId,printJobId:id,attemptNumber:1},data:submitted?{status:'DISPATCHED',dispatchedAt:new Date()}:{status:'FAILED',errorCode:'PRINT_RESULT_UNKNOWN',failedAt:new Date()}})
      })
    }catch{return {jobId:id,status:'UNKNOWN'}}
    return {jobId:id,status:submitted?'SUBMITTED':'UNKNOWN'}
  }finally{active=false}
}

// Export attempts are recorded without persisting the user's filesystem path.
export async function beginPdfExport(a:PrintArtifact):Promise<string>{
  if(!a.allowExport)throw new RpcFault('ACCESS_DENIED')
  const db=await connectDatabase(),id=randomUUID()
  const paper=a.settings.paper==='Letter'?'LETTER':a.settings.paper==='Legal'?'LEGAL':a.settings.paper==='80mm'?'RECEIPT_80MM':a.settings.paper==='58mm'?'RECEIPT_58MM':a.settings.paper
  await db.printJob.create({data:{id,tenantId:a.tenantId,legalEntityId:a.source.legalEntityId,branchId:a.source.branchId,jobKey:id,type:'EXPORT_PDF',documentType:a.source.documentType,documentId:a.source.documentId??a.artifactId,status:'READY',requestedById:a.userId,originDeviceId:a.deviceId,locale:a.settings.locale,textDirection:a.settings.direction==='rtl'?'RTL':'LTR',paperType:paper,renderedArtifactHash:a.sha256,renderedSizeBytes:BigInt(a.sizeBytes),documentTemplateId:a.template.contentHash?a.template.id:undefined,templateKeySnapshot:a.template.key,templateRevisionSnapshot:a.template.revision,templateContentHashSnapshot:a.template.contentHash,allowRetry:false}})
  return id
}
export async function finishPdfExport(id:string,saved:boolean):Promise<void>{
  const db=await connectDatabase()
  await db.printJob.update({where:{id},data:saved?{status:'COMPLETED',completedAt:new Date()}:{status:'FAILED',failedAt:new Date(),lastErrorCode:'PDF_EXPORT_FAILED'}})
}
