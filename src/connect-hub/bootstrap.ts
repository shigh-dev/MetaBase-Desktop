// src/connect-hub/bootstrap.ts
import { mkdir,lstat,writeFile,rename,rm } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { dirname } from 'node:path'
import { loadHubConfig } from './config'
import { isConnectPeerId } from '../shared/contracts/connect/connect.protocol'
import { HUB_MAX_ENROLLED } from '../shared/contracts/connect/connect.enrollment'
import { isHubPort,isPublicHubAddress } from '../shared/contracts/connect/connect.network'
export async function initializeHubConfig(path:string,publicIp:string,port=47835):Promise<void>{
 const publicAddress=`/ip4/${publicIp}/tcp/${port}`
 if(!isPublicHubAddress(publicAddress))throw new Error('HUB_PUBLIC_IPV4_REQUIRED')
 const dir=dirname(path);await mkdir(dir,{recursive:true,mode:0o700})
 const stat=await lstat(dir);if(!stat.isDirectory()||stat.isSymbolicLink()||(process.platform!=='win32'&&(stat.mode&0o077)!==0))throw new Error('HUB_PRIVATE_DIRECTORY_REQUIRED')
 await writeFile(path,JSON.stringify({version:1,publicAddress,listenPort:port,allowPeers:[],enrollment:true},null,2)+'\n',{flag:'wx',mode:0o600,flush:true})
}

export async function configureHostedHub(path:string,publicAddress:string,listenPort:number,localPeer:string):Promise<void>{
 if(!isPublicHubAddress(publicAddress)||!isHubPort(listenPort)||!isConnectPeerId(localPeer))throw new Error('HUB_CONFIG_INVALID')
 const dir=dirname(path);await mkdir(dir,{recursive:true,mode:0o700});const stat=await lstat(dir)
 if(!stat.isDirectory()||stat.isSymbolicLink()||(process.platform!=='win32'&&(stat.mode&0o077)!==0))throw new Error('HUB_PRIVATE_DIRECTORY_REQUIRED')
 const existing=await loadHubConfig(path).catch(error=>{if(error instanceof Error&&'code' in error&&error.code==='ENOENT')return null;throw error})
 const allowPeers=[...new Set([...(existing?.allowPeers??[]),localPeer])]
 if(allowPeers.length>HUB_MAX_ENROLLED)throw new Error('HUB_ENROLLMENT_LIMIT')
 const temp=`${path}.${randomUUID()}.tmp`
 try{await writeFile(temp,JSON.stringify({version:1,publicAddress,listenPort,allowPeers,enrollment:true},null,2)+'\n',{flag:'wx',mode:0o600,flush:true});await rename(temp,path)}finally{await rm(temp,{force:true}).catch(()=>undefined)}
}
