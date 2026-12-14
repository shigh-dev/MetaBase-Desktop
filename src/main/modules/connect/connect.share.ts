// src/main/modules/connect/connect.share.ts
import { readProtectedJson,writeProtectedJson } from '../backup/backup.protector'
import { isConnectDatasetList,type ConnectDataset } from '../../../shared/contracts/connect/connect.datasets'
import { connectRecord,exactKeys,isConnectPeerId } from '../../../shared/contracts/connect/connect.protocol'
import type { ConnectBinding } from './connect.identity'
export class ConnectShares {
 private readonly grants=new Map<string,ConnectDataset[]>()
 private constructor(private readonly path:string,private readonly binding:ConnectBinding){}
 static async open(path:string,binding:ConnectBinding):Promise<ConnectShares>{const s=new ConnectShares(path,binding);const raw=await readProtectedJson(path);if(raw===null)return s
 if(!connectRecord(raw)||!exactKeys(raw,['version','tenantId','deviceId','grants'])||raw.version!==1||raw.tenantId!==binding.tenantId||raw.deviceId!==binding.deviceId||!Array.isArray(raw.grants))throw new Error('CONNECT_SHARE_INVALID')
 for(const entry of raw.grants){if(!connectRecord(entry)||!exactKeys(entry,['peerId','datasets'])||!isConnectPeerId(entry.peerId)||!isConnectDatasetList(entry.datasets)||s.grants.has(entry.peerId))throw new Error('CONNECT_SHARE_INVALID');s.grants.set(entry.peerId,[...entry.datasets])}return s}
 get(peerId:string):ConnectDataset[]{return [...(this.grants.get(peerId)??[])]}
 async set(peerId:string,datasets:ConnectDataset[]):Promise<void>{const next=new Map(this.grants);if(datasets.length)next.set(peerId,[...datasets]);else next.delete(peerId);await writeProtectedJson(this.path,{version:1,tenantId:this.binding.tenantId,deviceId:this.binding.deviceId,grants:[...next].map(([id,list])=>({peerId:id,datasets:list}))});this.grants.clear();for(const [id,list] of next)this.grants.set(id,list)}
}
