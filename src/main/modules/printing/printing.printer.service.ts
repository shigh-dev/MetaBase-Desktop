import { BrowserWindow, webContents, app } from 'electron'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import { printingActor } from './printing.security'
import type { PrintArtifact } from './printing.artifacts.service'
import type { PrintPrinter } from '../../../shared/contracts/printing/printing-jobs'
import { print, getDefaultPrinter } from 'pdf-to-printer'
export function printParent(ctx:RpcContext):BrowserWindow{
  const sender=webContents.fromId(ctx.senderId),parent=sender&&BrowserWindow.fromWebContents(sender)
  if(!sender||sender.isDestroyed()||!parent||parent.isDestroyed()||parent.webContents!==sender)throw new RpcFault('ACCESS_DENIED')
  return parent
}
export async function listPrintPrinters(ctx:RpcContext):Promise<PrintPrinter[]>{
  await printingActor(ctx)
  if(process.platform!=='win32')return []
  const [printers, defaultPrinter] = await Promise.all([
  printParent(ctx).webContents.getPrintersAsync(),
  getDefaultPrinter().catch(() => null)
])

return printers
  .filter(p =>
    p.name.length > 0 &&
    p.name.length <= 256 &&
    !/[\u0000-\u001f\u007f"<>|;&`]/.test(p.name)
  )
  .slice(0, 100)
  .map(p => ({
    deviceName: p.name,
    displayName: p.displayName || p.name,
    isDefault: p.name === defaultPrinter?.name
  }))
}
export async function dispatchPdf(ctx:RpcContext,artifact:PrintArtifact,deviceName:string,copies:number,recheck:()=>Promise<unknown>):Promise<void>{
  if(process.platform!=='win32'||!(await listPrintPrinters(ctx)).some(p=>p.deviceName===deviceName))throw new RpcFault('UNAVAILABLE')
  const dir=await mkdtemp(join(app.getPath('temp'),'metabase-print-'))
  try{
    const path=join(dir,'document.pdf');await writeFile(path,artifact.bytes,{flag:'wx',mode:0o600})
    await recheck()
    // The adapter consumes the exact bytes approved in preview; no HTML re-render.
    const thermal=artifact.settings.paper==='80mm'||artifact.settings.paper==='58mm'
    await print(path,{printer:deviceName,copies,scale:'noscale',orientation:artifact.settings.orientation,...(thermal?{}:{paperSize:artifact.settings.paper}),monochrome:artifact.settings.monochrome,silent:true})
  }finally{await rm(dir,{recursive:true,force:true}).catch(()=>undefined)}
}
