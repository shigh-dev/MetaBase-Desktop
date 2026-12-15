// src/connect-hub/config.ts
import { lstat,readFile } from 'node:fs/promises'
import { dirname,resolve } from 'node:path'
import { connectRecord,exactKeys,isConnectPeerId } from '../shared/contracts/connect/connect.protocol'
import { HUB_MAX_ENROLLED } from '../shared/contracts/connect/connect.enrollment'
import { isHubBaseAddress,isHubWssAddress,isHubPort } from '../shared/contracts/connect/connect.network'
export interface HubConfig { websocket:boolean; publicAddress:string; listenPort:number; allowPeers:ReadonlySet<string>; seedPath:string; enrollment:boolean; stateDir:string }
export async function loadHubConfig(path:string):Promise<HubConfig>{
  const stat=await lstat(path);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>256*1024)throw new Error('HUB_CONFIG_INVALID')
  const raw:unknown=JSON.parse((await readFile(path,'utf8')).replace(/^\uFEFF/,''))
  if(!connectRecord(raw)||!(exactKeys(raw,['version','publicAddress','listenPort','allowPeers'])||(exactKeys(raw,['version','publicAddress','listenPort','allowPeers','enrollment'])&&typeof raw.enrollment==='boolean'))||raw.version!==1||!isHubBaseAddress(raw.publicAddress)||typeof raw.listenPort!=='number'||!Number.isInteger(raw.listenPort)||raw.listenPort<1||raw.listenPort>65535||!Array.isArray(raw.allowPeers)||raw.allowPeers.length>HUB_MAX_ENROLLED||!raw.allowPeers.every(isConnectPeerId))throw new Error('HUB_CONFIG_INVALID')
  const websocket=isHubWssAddress(raw.publicAddress);if(websocket&&!isHubPort(raw.listenPort))throw new Error('HUB_CONFIG_INVALID')
  const allowPeers=new Set<string>(raw.allowPeers)
  if(allowPeers.size!==raw.allowPeers.length)throw new Error('HUB_CONFIG_DUPLICATE_PEER')
  return {websocket,publicAddress:raw.publicAddress,listenPort:raw.listenPort,allowPeers,seedPath:resolve(dirname(path),'hub-identity.seed'),enrollment:raw.enrollment===true,stateDir:resolve(dirname(path),'enrollment')}
}
