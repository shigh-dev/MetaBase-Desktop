// src/main/modules/connect/connect.store.ts
import { readProtectedJson, writeProtectedJson } from '../backup/backup.protector'
import { connectRecord, exactKeys, isConnectLabel, isConnectPeerId } from '../../../shared/contracts/connect/connect.protocol'
import { isConnectEndpoint } from '../../../shared/contracts/connect/connect.pairing'
import type { TrustedPeerView } from '../../../shared/contracts/connect/connect.transport'
import { matchesBinding, type ConnectBinding } from './connect.identity'
import { isConnectRelationshipRole,isConnectRequestId } from '../../../shared/contracts/connect/connect.device-id'
import { deviceAlias } from './connect.relationship'
import { normalizeEndpoint } from './connect.discovery'
export class ConnectStore {
  private peers = new Map<string,TrustedPeerView>()
  private constructor(private readonly path: string, private readonly binding: ConnectBinding, private readonly self: string) {}
  static async open(path: string, binding: ConnectBinding, self: string): Promise<ConnectStore> {
    return this.parse(path,binding,self,await readProtectedJson(path))
  }
  static async history(path:string,binding:ConnectBinding):Promise<TrustedPeerView[]> {
    const raw=await readProtectedJson(path)
    if(raw===null)return []
    if(!connectRecord(raw)||!isConnectPeerId(raw.self))throw new Error('CONNECT_TRUST_INVALID')
    return this.parse(path,binding,raw.self,raw).list()
  }
  private static parse(path:string,binding:ConnectBinding,self:string,raw:unknown):ConnectStore {
    const store=new ConnectStore(path,binding,self)
    if(raw===null)return store
    if (!connectRecord(raw) || !exactKeys(raw,['version','tenantId','deviceId','self','peers']) || raw.version !== 1 || !matchesBinding(raw,binding) || raw.self !== self || !Array.isArray(raw.peers)) throw new Error('CONNECT_TRUST_INVALID')
    for (const peer of raw.peers) {
      if (!connectRecord(peer) || !(exactKeys(peer,['peerId','addresses','label','pairedAt'])||(exactKeys(peer,['peerId','addresses','label','pairedAt','role','requestId'])&&isConnectRelationshipRole(peer.role)&&isConnectRequestId(peer.requestId))) || !isConnectEndpoint(peer) || !isConnectLabel(peer.label) || typeof peer.pairedAt !== 'number' || !Number.isSafeInteger(peer.pairedAt) || peer.pairedAt <= 0 || peer.peerId === self || store.peers.has(peer.peerId)) throw new Error('CONNECT_TRUST_INVALID')
      store.peers.set(peer.peerId,{...normalizeEndpoint(peer),label:peer.label,pairedAt:peer.pairedAt,...(isConnectRelationshipRole(peer.role)&&isConnectRequestId(peer.requestId)?{role:peer.role,requestId:peer.requestId}:{})})
    }
    return store
  }
  list(): TrustedPeerView[] { return [...this.peers.values()].map(p=>({...p,shortId:deviceAlias(p.peerId),addresses:[...p.addresses]})) }
  get(id: string): TrustedPeerView | undefined { const p=this.peers.get(id); return p && {...p,shortId:deviceAlias(p.peerId),addresses:[...p.addresses]} }
  has(id: string): boolean { return this.peers.has(id) }
  private async commit(next: Map<string,TrustedPeerView>): Promise<void> {
    await writeProtectedJson(this.path,{version:1,tenantId:this.binding.tenantId,deviceId:this.binding.deviceId,self:this.self,peers:[...next.values()]})
    this.peers=next
  }
  async put(peer: TrustedPeerView): Promise<void> {
    if (peer.peerId === this.self || !isConnectLabel(peer.label)||!isConnectRelationshipRole(peer.role)||!isConnectRequestId(peer.requestId)) throw new Error('CONNECT_TRUST_INVALID')
    const next=new Map(this.peers); next.set(peer.peerId,{...normalizeEndpoint(peer),label:peer.label,pairedAt:peer.pairedAt,...(isConnectRelationshipRole(peer.role)&&isConnectRequestId(peer.requestId)?{role:peer.role,requestId:peer.requestId}:{})}); await this.commit(next)
  }
  async remove(id: string): Promise<void> { const next=new Map(this.peers); next.delete(id); await this.commit(next) }
}
