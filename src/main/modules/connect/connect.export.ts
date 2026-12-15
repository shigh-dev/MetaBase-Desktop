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
import type { ConnectCachePage } from '../../../shared/contracts/connect/connect.sync'
import { BRANCH_BUSINESS_VIEWS, type BranchBusinessExportRequest } from '../../../shared/contracts/connect/connect.business'
import { queryBranchBusiness } from './connect.business-query'
import type { ConnectCache } from './connect.cache'
import { buildConnectCsv } from './connect.csv'
import { buildConnectPdf } from './connect.report'
// Only export a checked page, not arbitrary renderer data or a remote path. No financial posting or local print-job FK.
export async function exportConnectPage(ctx:RpcContext,cache:ConnectCache,label:string,q:ConnectExportRequest,authorize:()=>Promise<void>):Promise<ConnectExportResult>{
 const verify=()=>{const info=cache.info();if(!info||info.capturedAt!==q.capturedAt||info.receivedAt!==q.receivedAt||!info.datasets.includes(q.dataset))throw new RpcFault('CONFLICT')}
 await authorize();verify();const page=cache.read(q.dataset,q.index)
 if(q.columns.some(c=>!page.columns.includes(c)))throw new RpcFault('INVALID_REQUEST')
 return savePage(ctx,page,q,label,authorize,verify)
}
// Recompute the selected business page in Main; renderer never supplies content or a file path.
export async function exportBranchBusiness(ctx:RpcContext,cache:ConnectCache,label:string,peerId:string,request:BranchBusinessExportRequest,authorize:()=>Promise<void>):Promise<ConnectExportResult>{
 const {info,revision}=cache.workspaceSnapshot()
 if(!info||revision!==request.query.revision)throw new RpcFault('CONFLICT')
 const verify=()=>{const current=cache.workspaceSnapshot();if(current.revision!==revision||!current.info||Date.now()>=info.expiresAt)throw new RpcFault('CONFLICT')}
 const result=await queryBranchBusiness(cache,request.query,authorize)
 const spec=BRANCH_BUSINESS_VIEWS[request.query.view]
 const columns=[...spec.fields]
 const page:ConnectCachePage={dataset:spec.dataset,columns,rows:result.items.map(row=>row.values),capturedAt:info.capturedAt,nextIndex:null}
 const q:ConnectExportRequest={peerId,dataset:spec.dataset,index:request.query.page-1,capturedAt:info.capturedAt,receivedAt:info.receivedAt,format:request.format,locale:request.locale,columns}
 await authorize();verify();return savePage(ctx,page,q,label,authorize,verify)
}
async function savePage(ctx:RpcContext,page:ConnectCachePage,q:ConnectExportRequest,label:string,authorize:()=>Promise<void>,verify:()=>void):Promise<ConnectExportResult>{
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
