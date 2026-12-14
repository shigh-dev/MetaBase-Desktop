// src/main/modules/connect/connect.export.ts
import { dialog } from 'electron'
import { randomUUID } from 'node:crypto'
import { open,rename,rm,lstat } from 'node:fs/promises'
import { dirname,join } from 'node:path'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { printParent } from '../printing/printing.printer.service'
import { safeDirectory } from '../backup/backup.local-paths'
import type { ConnectExportRequest,ConnectExportResult } from '../../../shared/contracts/connect/connect.export'
import type { ConnectCache } from './connect.cache'
import { buildConnectCsv } from './connect.csv'
import { buildConnectPdf } from './connect.report'
// Only export a checked page, not arbitrary renderer data or a remote path. No financial posting or local print-job FK.
export async function exportConnectPage(ctx:RpcContext,cache:ConnectCache,label:string,q:ConnectExportRequest,authorize:()=>Promise<void>):Promise<ConnectExportResult>{
 const verify=()=>{const info=cache.info();if(!info||info.capturedAt!==q.capturedAt||info.receivedAt!==q.receivedAt||!info.datasets.includes(q.dataset))throw new RpcFault('CONFLICT')}
 await authorize();verify();const page=cache.read(q.dataset,q.index)
 if(q.columns.some(c=>!page.columns.includes(c)))throw new RpcFault('INVALID_REQUEST')
 const selected=await dialog.showSaveDialog(printParent(ctx),{defaultPath:`MetaBase-${q.dataset}-${q.index+1}.${q.format}`,filters:[{name:q.format.toUpperCase(),extensions:[q.format]}]})
 if(selected.canceled||!selected.filePath)return {status:'cancelled'}
 const file=selected.filePath;if(!file.toLowerCase().endsWith('.'+q.format))throw new RpcFault('INVALID_REQUEST')
 const folder=dirname(file);await safeDirectory(folder);await authorize();verify()
 const existing=await lstat(file).catch((e:NodeJS.ErrnoException)=>{if(e.code==='ENOENT')return null;throw e})
 if(existing&&(!existing.isFile()||existing.isSymbolicLink()))throw new RpcFault('INVALID_REQUEST')
 const bytes=q.format==='csv'?buildConnectCsv(page,q.columns,label,q.receivedAt):await buildConnectPdf(page,q,label)
 const temp=join(folder,`.metabase-connect-${randomUUID()}.tmp`);let created=false
 try{await authorize();verify();const handle=await open(temp,'wx',0o600);created=true;try{await handle.writeFile(bytes);await handle.sync()}finally{await handle.close()};await authorize();verify();await safeDirectory(folder);await rename(temp,file);created=false;return {status:'saved'}}finally{bytes.fill(0);if(created)await rm(temp,{force:true}).catch(()=>undefined)}
}
