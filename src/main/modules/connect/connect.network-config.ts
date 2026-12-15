// src/main/modules/connect/connect.network-config.ts
import { open,lstat,rename,writeFile,rm }  from 'node:fs/promises'
import { connectRecord,exactKeys } from '../../../shared/contracts/connect/connect.protocol'
import { isHubPort,localHubDial,parseHubAddress,type ConnectHubAddress } from '../../../shared/contracts/connect/connect.network'
import { randomUUID } from 'node:crypto'
import { defaultConnectHub } from './connect.provisioning'
export interface ConnectNetworkConfig { path?:string; hub?:ConnectHubAddress; hostPort?:number; localAddress?:string; invalid:boolean }
export async function loadConnectNetworkConfig(path?:string):Promise<ConnectNetworkConfig>{
  if(!path)return defaultConnectHub()
  try{
    const stat=await lstat(path)
    if(!stat.isFile()||stat.isSymbolicLink()||stat.size>4096)throw new Error('CONNECT_HUB_CONFIG_INVALID')
    const file=await open(path,'r')
    try{
      const current=await file.stat();if(!current.isFile()||current.size>4096)throw new Error('CONNECT_HUB_CONFIG_INVALID')
      const data=Buffer.alloc(4097),{bytesRead}=await file.read(data,0,data.length,0)
      if(bytesRead>4096)throw new Error('CONNECT_HUB_CONFIG_INVALID')
      const raw:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data.subarray(0,bytesRead)).replace(/^\uFEFF/,''))
      if(!connectRecord(raw)||raw.version!==1)throw new Error('CONNECT_HUB_CONFIG_INVALID')
      if(exactKeys(raw,['version','hub']))return raw.hub===null?{path,invalid:false}:{path,hub:parseHubAddress(raw.hub),invalid:false}
      if(!exactKeys(raw,['version','hub','hostPort'])||!isHubPort(raw.hostPort))throw new Error('CONNECT_HUB_CONFIG_INVALID')
      const hub=parseHubAddress(raw.hub);return {path,hub,hostPort:raw.hostPort,localAddress:localHubDial(hub,raw.hostPort),invalid:false}
    }finally{await file.close()}
  }catch(error){return error instanceof Error&&'code' in error&&error.code==='ENOENT'?{path,...defaultConnectHub()}:{path,invalid:true}}
}

export async function saveConnectNetworkConfig(path:string,hub:string|null,hostPort?:number):Promise<void>{
 if(hub!==null)parseHubAddress(hub)
 if(hostPort!==undefined&&(!hub||!isHubPort(hostPort)))throw new Error('CONNECT_HUB_CONFIG_INVALID')
 try{const stat=await lstat(path);if(!stat.isFile()||stat.isSymbolicLink())throw new Error('CONNECT_HUB_CONFIG_INVALID')}catch(e){if(!(e instanceof Error&&'code' in e&&e.code==='ENOENT'))throw e}
 const temp=`${path}.${randomUUID()}.tmp`
 try{await writeFile(temp,JSON.stringify({version:1,hub,...(hostPort===undefined?{}:{hostPort})}),{flag:'wx',mode:0o600,flush:true});await rename(temp,path)}finally{await rm(temp,{force:true}).catch(()=>undefined)}
}
