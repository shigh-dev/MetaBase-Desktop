import { BrowserWindow, session } from 'electron'
import { randomUUID } from 'node:crypto'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { isPrintSettings, type PrintSettings } from '../../../shared/contracts/printing/printing-template'
import { PRINT_LAYOUT_LIMITS } from "./printing.layout"
export const MAX_PDF_BYTES=24*1024*1024
let active=false
export async function generatePrintPdf(html:string,settings:PrintSettings):Promise<Buffer>{
  if(!isPrintSettings(settings)||Buffer.byteLength(html,'utf8')>PRINT_LAYOUT_LIMITS.htmlBytes)throw new RpcFault('INVALID_PAYLOAD')
  if(active)throw new RpcFault('BUSY')
  active=true
  let win:BrowserWindow|undefined
  let ses:Electron.Session|undefined
  let registered=false
  let timer:ReturnType<typeof setTimeout>|undefined
  try{
    ses=session.fromPartition('metabase-print-render')
    ses.setPermissionRequestHandler((_w,_p,cb)=>cb(false));ses.setPermissionCheckHandler(()=>false)
    ses.webRequest.onBeforeRequest((details,cb)=>cb({cancel:!details.url.startsWith('metabase-print://document/')&&!details.url.startsWith('data:')}))
    win=new BrowserWindow({show:false,skipTaskbar:true,webPreferences:{session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false,javascript:false,webSecurity:true,allowRunningInsecureContent:false,devTools:false,plugins:false}})
    const w=win
    w.webContents.setWindowOpenHandler(()=>({action:'deny'}));w.webContents.on('will-navigate',e=>e.preventDefault());w.webContents.on('will-redirect',e=>e.preventDefault())
    const isolatedSession=ses
    const work=async()=>{
      // Serve one document through the isolated session; avoid oversized data URLs.
      const url='metabase-print://document/'+randomUUID()
      // Electron protocol handler is scoped to this non-persistent partition.
      isolatedSession.protocol.handle('metabase-print',r=>r.url===url?new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}):new Response('',{status:403}))
      registered=true
      await w.loadURL(url);const pdf=await w.webContents.printToPDF({printBackground:true,preferCSSPageSize:true,displayHeaderFooter:false,pageSize:settings.paper==='Letter'?'Letter':settings.paper==='Legal'?'Legal':settings.paper==='A5'?'A5':settings.paper==='80mm'?{width:80/25.4,height:200/25.4}:settings.paper==='58mm'?{width:58/25.4,height:200/25.4}:'A4',landscape:settings.orientation==='landscape',margins:{top:0,bottom:0,left:0,right:0}})
        if(pdf.length<5||pdf.length>MAX_PDF_BYTES||pdf.subarray(0,5).toString()!=='%PDF-')throw new RpcFault('UNAVAILABLE');return pdf

    }
    return await Promise.race([work(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new RpcFault('UNAVAILABLE')),60000)})])
  }finally{if(timer)clearTimeout(timer);if(win&&!win.isDestroyed())win.destroy();try{if(registered)ses?.protocol.unhandle('metabase-print')}finally{active=false}}
}
