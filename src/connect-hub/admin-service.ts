// src/connect-hub/admin-service.ts
import { join } from 'node:path'
import { open,rm } from 'node:fs/promises'
import { peerIdFromPrivateKey } from '@libp2p/peer-id'
import { loadHubConfig } from './config'
import { loadHubIdentity } from './identity'
import { ensureEnrollmentDir,readApproved,readPending,writeApproved } from './enrollment-store'
import { isConnectPeerId } from '../shared/contracts/connect/connect.protocol'
import { HUB_MAX_ENROLLED } from '../shared/contracts/connect/connect.enrollment'
import { deviceAlias } from '../main/modules/connect/connect.relationship'
export async function hubIdentityAddress(path:string):Promise<string>{
 const config=await loadHubConfig(path),key=await loadHubIdentity(config.seedPath)
 return `${config.publicAddress}/p2p/${peerIdFromPrivateKey(key).toString()}`
}
export async function hubDevices(path:string){
 const config=await loadHubConfig(path)
 if(!config.enrollment)throw new Error('HUB_ENROLLMENT_DISABLED')
 await ensureEnrollmentDir(config.stateDir)
 const approved=new Set([...config.allowPeers,...await readApproved(config.stateDir)])
 return {approved:[...approved].sort().map(peerId=>({peerId,deviceId:deviceAlias(peerId),fixed:config.allowPeers.has(peerId)})),pending:(await readPending(config.stateDir)).filter(p=>!approved.has(p.peerId)).map(p=>({...p,deviceId:deviceAlias(p.peerId)}))}
}
export async function changeHubDevice(path:string,peer:string,command:'approve'|'revoke',verified:boolean,authorize:()=>Promise<void>=async()=>undefined):Promise<void>{
 const config=await loadHubConfig(path),self=peerIdFromPrivateKey(await loadHubIdentity(config.seedPath)).toString()
 if(!config.enrollment||!isConnectPeerId(peer)||peer===self||!verified||!['approve','revoke'].includes(command))throw new Error('HUB_ADMIN_INVALID')
 await ensureEnrollmentDir(config.stateDir)
 const lock=join(config.stateDir,'admin.lock'),file=await open(lock,'wx',0o600)
 try{
  await authorize()
  const approved=await readApproved(config.stateDir)
  if(command==='approve'){
   if(!config.allowPeers.has(peer)&&!approved.has(peer)&&!(await readPending(config.stateDir)).some(item=>item.peerId===peer))throw new Error('HUB_PENDING_NOT_FOUND')
   const all=new Set([...config.allowPeers,...approved]);if(!all.has(peer)&&[...all].some(id=>deviceAlias(id)===deviceAlias(peer)))throw new Error('HUB_ID_COLLISION')
   if(!config.allowPeers.has(peer))approved.add(peer);if(new Set([...config.allowPeers,...approved]).size>HUB_MAX_ENROLLED)throw new Error('HUB_ENROLLMENT_LIMIT')
  }else{if(config.allowPeers.has(peer))throw new Error('HUB_STATIC_PEER');approved.delete(peer)}
  await authorize();await writeApproved(config.stateDir,approved)
 }finally{await file.close();await rm(lock,{force:true})}
}
