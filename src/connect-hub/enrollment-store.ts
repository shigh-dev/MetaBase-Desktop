// src/connect-hub/enrollment-store.ts
import { randomUUID } from 'node:crypto'
import { lstat,mkdir,readFile,rename,rm,writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { connectRecord,exactKeys,isConnectPeerId } from '../shared/contracts/connect/connect.protocol'
import { HUB_MAX_ENROLLED,HUB_MAX_PENDING,HUB_PENDING_TTL_MS } from '../shared/contracts/connect/connect.enrollment'
export interface PendingEnrollment {peerId:string;requestedAt:number}
function missing(error:unknown):boolean{return error instanceof Error&&'code' in error&&error.code==='ENOENT'}
export async function ensureEnrollmentDir(dir:string):Promise<void>{
 await mkdir(dir,{recursive:true,mode:0o700});const stat=await lstat(dir)
 if(!stat.isDirectory()||stat.isSymbolicLink()||(process.platform!=='win32'&&(stat.mode&0o077)!==0))throw new Error('HUB_ENROLLMENT_DIRECTORY_INVALID')
}
async function readState(dir:string,name:string):Promise<unknown>{
 const path=join(dir,name)
 try{const stat=await lstat(path);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>512*1024||(process.platform!=='win32'&&(stat.mode&0o077)!==0))throw new Error('HUB_ENROLLMENT_STATE_INVALID');return JSON.parse(await readFile(path,'utf8'))}catch(error){if(missing(error))return undefined;throw error}
}
async function writeState(dir:string,name:string,value:unknown):Promise<void>{
 const path=join(dir,name),temp=join(dir,`.${name}.${randomUUID()}.tmp`)
 try{await writeFile(temp,JSON.stringify(value),{flag:'wx',mode:0o600,flush:true});await rename(temp,path)}finally{await rm(temp,{force:true}).catch(()=>undefined)}
}
export async function readApproved(dir:string):Promise<Set<string>>{
 const raw=await readState(dir,'approved.json');if(raw===undefined)return new Set()
 if(!connectRecord(raw)||!exactKeys(raw,['version','peers'])||raw.version!==1||!Array.isArray(raw.peers)||raw.peers.length>HUB_MAX_ENROLLED||!raw.peers.every(isConnectPeerId)||new Set(raw.peers).size!==raw.peers.length)throw new Error('HUB_ENROLLMENT_STATE_INVALID')
 return new Set(raw.peers)
}
export async function writeApproved(dir:string,peers:ReadonlySet<string>):Promise<void>{
 if(peers.size>HUB_MAX_ENROLLED||![...peers].every(isConnectPeerId))throw new Error('HUB_ENROLLMENT_LIMIT')
 await writeState(dir,'approved.json',{version:1,peers:[...peers].sort()})
}
export async function readPending(dir:string,now=Date.now()):Promise<PendingEnrollment[]>{
 const raw=await readState(dir,'pending.json');if(raw===undefined)return []
 if(!connectRecord(raw)||!exactKeys(raw,['version','requests'])||raw.version!==1||!Array.isArray(raw.requests)||raw.requests.length>HUB_MAX_PENDING)throw new Error('HUB_ENROLLMENT_STATE_INVALID')
 const seen=new Set<string>(),valid:PendingEnrollment[]=[]
 for(const item of raw.requests){if(!connectRecord(item)||!exactKeys(item,['peerId','requestedAt'])||!isConnectPeerId(item.peerId)||typeof item.requestedAt!=='number'||!Number.isSafeInteger(item.requestedAt)||item.requestedAt<0||seen.has(item.peerId))throw new Error('HUB_ENROLLMENT_STATE_INVALID');seen.add(item.peerId);if(item.requestedAt<=now&&now-item.requestedAt<HUB_PENDING_TTL_MS)valid.push({peerId:item.peerId,requestedAt:item.requestedAt})}
 return valid
}
export class EnrollmentStore {
 private tail:Promise<unknown>=Promise.resolve()
 constructor(private readonly dir:string){}
 request(peerId:string,permitted:(peer:string)=>boolean):Promise<'approved'|'pending'|'busy'> {
  const operation=this.tail.then(async()=>{
   if(!isConnectPeerId(peerId))throw new Error('HUB_ENROLLMENT_INVALID')
   if(permitted(peerId))return 'approved' as const
   const pending=(await readPending(this.dir)).filter(item=>!permitted(item.peerId))
   if(pending.some(item=>item.peerId===peerId))return 'pending' as const
   if(pending.length>=HUB_MAX_PENDING)return 'busy' as const
   pending.push({peerId,requestedAt:Date.now()});await writeState(this.dir,'pending.json',{version:1,requests:pending});return 'pending' as const
  });this.tail=operation.catch(()=>undefined);return operation
 }
}
