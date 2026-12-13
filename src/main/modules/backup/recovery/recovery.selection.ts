// src/main/modules/backup/recovery/recovery.selection.ts
import { BrowserWindow,dialog,webContents } from 'electron'
import { randomUUID } from 'node:crypto'
import { basename,dirname } from 'node:path'
import { lstat } from 'node:fs/promises'
import { safeDirectory } from '../backup.local-paths'
import { isRecoveryPending } from './recovery.gate'
interface Selection {id:string;path:string;expires:number}
const selections=new Map<number,Selection>()
let selecting=false
async function validatePath(path:string){
 await safeDirectory(dirname(path));const stat=await lstat(path,{bigint:true})
 if(!stat.isFile()||stat.isSymbolicLink()||stat.size<55n||!path.toLowerCase().endsWith('.mbbackup'))throw new Error('BACKUP_FILE_INVALID')
 return path
}
export async function selectRecoveryFile(senderId:number):Promise<{selectionId:string;name:string}|null>{
 if(selecting||isRecoveryPending())throw new Error('BACKUP_BUSY');selecting=true
 try{
  const wc=webContents.fromId(senderId),win=wc&&BrowserWindow.fromWebContents(wc)
  if(!wc||!win||wc.isDestroyed()||win.isDestroyed())throw new Error('BACKUP_UNAVAILABLE')
  const now=Date.now();for(const [id,v] of selections)if(v.expires<=now||!webContents.fromId(id))selections.delete(id)
  if(selections.size>=32&&!selections.has(senderId))throw new Error('BACKUP_BUSY')
  selections.delete(senderId)
  const result=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'MetaBase Backup',extensions:['mbbackup']}]})
  if(result.canceled||result.filePaths.length!==1)return null
  const path=await validatePath(result.filePaths[0]);if(wc.isDestroyed()||isRecoveryPending())throw new Error('BACKUP_UNAVAILABLE')
  const id=randomUUID();selections.set(senderId,{id,path,expires:Date.now()+15*60_000})
  return {selectionId:id,name:basename(path)}
 }finally{selecting=false}
}
export async function takeRecoveryFile(senderId:number,id:string):Promise<string>{
 const selected=selections.get(senderId)
 if(!selected||selected.id!==id||selected.expires<=Date.now())throw new Error('BACKUP_SELECTION_EXPIRED')
 selections.delete(senderId);return validatePath(selected.path)
}
