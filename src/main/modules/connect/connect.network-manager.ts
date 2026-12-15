// src/main/modules/connect/connect.network-manager.ts
import { join } from 'node:path'
import { configureHostedHub } from '../../../connect-hub/bootstrap'
import { hubIdentityAddress,hubDevices,changeHubDevice } from '../../../connect-hub/admin-service'
import { hostConfigPath } from './connect.hub-host'
import { loadConnectNetworkConfig,saveConnectNetworkConfig } from './connect.network-config'
import type { HubDevicesView,NetworkSetup,NetworkAdminView,HubDecision } from '../../../shared/contracts/connect/connect.network-control'
export async function networkAdminView(root:string,localPeerId:string|null,hostRunning:boolean,hostError:boolean):Promise<NetworkAdminView>{
 const cfg=await loadConnectNetworkConfig(join(root,'network.json'))
 return {mode:cfg.invalid?'invalid':cfg.hostPort!==undefined?'host':cfg.hub?'client':'lan',hubAddress:cfg.hub?.address??null,hostPort:cfg.hostPort??null,localPeerId,hostRunning,hostError}
}
export async function configureNetwork(root:string,q:NetworkSetup,self:string,authorize:()=>Promise<void>):Promise<void>{
 const target=join(root,'network.json');await authorize()
 if(q.mode==='lan'){await saveConnectNetworkConfig(target,null);return}
 if(q.mode==='client'){await saveConnectNetworkConfig(target,q.hubAddress);return}
 const path=hostConfigPath(root)
 await configureHostedHub(path,q.publicAddress,q.listenPort,self)
 const address=await hubIdentityAddress(path);await authorize();await saveConnectNetworkConfig(target,address,q.listenPort)
}
async function requireHost(root:string){const cfg=await loadConnectNetworkConfig(join(root,'network.json'));if(cfg.invalid||cfg.hostPort===undefined||!cfg.hub)throw new Error('CONNECT_ACCESS_DENIED');const path=hostConfigPath(root);if(await hubIdentityAddress(path)!==cfg.hub.address)throw new Error('CONNECT_ACCESS_DENIED');return path}
export async function listHostedDevices(root:string,offset:number):Promise<HubDevicesView>{
 const data=await hubDevices(await requireHost(root)),items=[...data.pending.map(p=>({peerId:p.peerId,deviceId:p.deviceId,state:'pending' as const,fixed:false})),...data.approved.map(p=>({...p,state:'approved' as const}))]
 return {items:items.slice(offset,offset+25),total:items.length,offset}
}
export async function decideHostedDevice(root:string,q:HubDecision,authorize:()=>Promise<void>):Promise<void>{const path=await requireHost(root);await authorize();await changeHubDevice(path,q.peerId,q.decision,q.verified,authorize)}
