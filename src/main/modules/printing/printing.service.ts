import { dialog } from 'electron'
import { randomUUID } from 'node:crypto'
import { writeFile, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import type { PrintPreviewRequest, PrintSubmitRequest } from '../../../shared/contracts/printing/printing'
import { printingActor } from './printing.security'
import { getPrintProvider } from './printing.providers'
import { resolvePrintBranding } from './printing.branding.service'
import { authorizeInvoiceBalanceAccess } from './printing.invoice-balances'
import { resolvePrintingTemplate } from './printing.templates'
import { renderPrintDocument } from './printing.renderer'
import { generatePrintPdf } from './printing.pdf.service'
import { storePrintArtifact, accessPrintArtifact, releasePrintArtifact } from './printing.artifacts.service'
import { listPrintPrinters, printParent } from './printing.printer.service'
import { submitPrintJob,beginPdfExport,finishPdfExport } from './printing.jobs.service'
const active=new Set<number>(), exporting=new Set<number>()
export const printingService={
  async preview(ctx:RpcContext,input:PrintPreviewRequest){
    if(active.size>=1||active.has(ctx.senderId))throw new RpcFault('BUSY')
    active.add(ctx.senderId)
    try{
      await printingActor(ctx)
      const provider=getPrintProvider(input.source.documentType)
      const doc=await provider.load(ctx,input.source,input.settings)
      const brand=await resolvePrintBranding(ctx,input.source)
      const resolved=await resolvePrintingTemplate(ctx,input.source,input.settings,input.template)
      const html=renderPrintDocument({...doc,branding:brand},resolved.settings,undefined,resolved.project??undefined)
      const pdf=await generatePrintPdf(html,resolved.settings)
      await provider.authorize(ctx,input.source)
      if(doc.requiresPartyFinancialAccess)await authorizeInvoiceBalanceAccess(ctx,input.source)
      return storePrintArtifact(ctx,input.source,resolved.settings,doc.title,pdf,resolved.snapshot,resolved.allowExport,resolved.allowReprint,doc.requiresPartyFinancialAccess===true)
    }finally{active.delete(ctx.senderId)}
  },
  release:releasePrintArtifact,
  printers:listPrintPrinters,
  async submit(ctx:RpcContext,input:PrintSubmitRequest){return submitPrintJob(ctx,await accessPrintArtifact(ctx,input.artifactId),input.deviceName,input.copies)},
  async export(ctx:RpcContext,id:string):Promise<{status:'SAVED'|'SAVED_UNRECORDED'|'CANCELLED'}>{
    if(exporting.has(ctx.senderId))throw new RpcFault('BUSY');exporting.add(ctx.senderId)
    let temporary:string|undefined,jobId:string|undefined
    try{
      const a=await accessPrintArtifact(ctx,id)
      if(!a.allowExport)throw new RpcFault('ACCESS_DENIED')
      const result=await dialog.showSaveDialog(printParent(ctx),{defaultPath:'MetaBase.pdf',filters:[{name:'PDF',extensions:['pdf']}]})
      if(result.canceled||!result.filePath)return {status:'CANCELLED'}
      if(!/\.pdf$/i.test(result.filePath))throw new RpcFault('INVALID_REQUEST')
      await accessPrintArtifact(ctx,id)
      jobId=await beginPdfExport(a)
      temporary=join(dirname(result.filePath),`.metabase-${randomUUID()}.tmp`)
      await writeFile(temporary,a.bytes,{flag:'wx',mode:0o600});await accessPrintArtifact(ctx,id);await rename(temporary,result.filePath);temporary=undefined
      try{await finishPdfExport(jobId,true)}catch{return {status:'SAVED_UNRECORDED'}}
      return {status:'SAVED'}
    }catch(error){if(jobId)await finishPdfExport(jobId,false).catch(()=>undefined);throw error}finally{if(temporary)await rm(temporary,{force:true}).catch(()=>undefined);exporting.delete(ctx.senderId)}
  }
}
