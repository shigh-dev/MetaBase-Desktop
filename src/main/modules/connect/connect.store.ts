// src/main/modules/connect/connect.store.ts
import { readProtectedJson, writeProtectedJson } from '../backup/backup.protector'
import { connectRecord, exactKeys, isConnectLabel, isConnectPeerId } from '../../../shared/contracts/connect/connect.protocol'
import { isConnectEndpoint } from '../../../shared/contracts/connect/connect.pairing'
import type { TrustedPeerView } from '../../../shared/contracts/connect/connect.transport'
import { matchesBinding, type ConnectBinding } from './connect.identity'
import { isConnectRelationshipRole,isConnectRequestId } from '../../../shared/contracts/connect/connect.device-id'
import { CONNECT_CONSENT_POLICY,isConnectConsentPolicy } from '../../../shared/contracts/connect/connect.consent'
import { deviceAlias } from './connect.relationship'
import { normalizeEndpoint } from './connect.discovery'
import { parseRevocations,hasLegacyRoutes,relationshipKey,MAX_REVOKED_RELATIONSHIPS,MAX_PENDING_REVOCATIONS,type RevokedRelationship,type PendingRevocation } from './connect.store-schema'
export class ConnectStore {
  private peers = new Map<string,TrustedPeerView>()
  private revoked = new Map<string,RevokedRelationship>()
  private outbox = new Map<string,PendingRevocation>()
  private writing:Promise<unknown>=Promise.resolve()
  private constructor(private readonly path: string, private readonly binding: ConnectBinding, private readonly self: string) {}
  static async open(path: string, binding: ConnectBinding, self: string): Promise<ConnectStore> {
    const raw=await readProtectedJson(path),store=this.parse(path,binding,self,raw)
    // Persist only normalized, non-dialable endpoints; keep trust IDs and revocation tombstones.
    if(hasLegacyRoutes(raw))await store.commit(store.peers)
    return store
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
    if (!connectRecord(raw) || !((raw.version===1&&exactKeys(raw,['version','tenantId','deviceId','self','peers']))||(raw.version===2&&exactKeys(raw,['version','tenantId','deviceId','self','peers','revoked','outbox']))) || !matchesBinding(raw,binding) || raw.self !== self || !Array.isArray(raw.peers)) throw new Error('CONNECT_TRUST_INVALID')
    for (const peer of raw.peers) {
      if (!connectRecord(peer) || !(exactKeys(peer,['peerId','addresses','label','pairedAt'])||(exactKeys(peer,['peerId','addresses','label','pairedAt','role','requestId'])&&isConnectRelationshipRole(peer.role)&&isConnectRequestId(peer.requestId))||(exactKeys(peer,['peerId','addresses','label','pairedAt','role','requestId','consentPolicy'])&&isConnectRelationshipRole(peer.role)&&isConnectRequestId(peer.requestId)&&isConnectConsentPolicy(peer.consentPolicy))) || !isConnectEndpoint(peer) || !isConnectLabel(peer.label) || typeof peer.pairedAt !== 'number' || !Number.isSafeInteger(peer.pairedAt) || peer.pairedAt <= 0 || peer.peerId === self || store.peers.has(peer.peerId)) throw new Error('CONNECT_TRUST_INVALID')
      store.peers.set(peer.peerId,{...normalizeEndpoint(peer),label:peer.label,pairedAt:peer.pairedAt,...(isConnectRelationshipRole(peer.role)&&isConnectRequestId(peer.requestId)?{role:peer.role,requestId:peer.requestId}:{}),...(isConnectRelationshipRole(peer.role)&&isConnectConsentPolicy(peer.consentPolicy)?{consentPolicy:peer.consentPolicy}:{})})
    }
    if(raw.version===2){
      const {revoked,outbox}=parseRevocations(raw.revoked,raw.outbox,self)
      store.revoked=revoked;store.outbox=outbox
      for(const peer of store.peers.values())if(peer.requestId&&store.isRevoked(peer.peerId,peer.requestId))throw new Error('CONNECT_TRUST_INVALID')
    }
    return store
  }
  list(): TrustedPeerView[] { return [...this.peers.values()].map(p=>({...p,shortId:deviceAlias(p.peerId),addresses:[...p.addresses]})) }
  get(id: string): TrustedPeerView | undefined { const p=this.peers.get(id); return p && {...p,shortId:deviceAlias(p.peerId),addresses:[...p.addresses]} }
  has(id: string): boolean { return this.peers.has(id) }
  isRevoked(id:string,requestId:string):boolean{return this.revoked.has(relationshipKey(id,requestId))}
  pendingCleanup():Array<{peerId:string;requestId:string;pairedAt:number}>{return [...this.revoked.values()].flatMap(item=>item.cacheAt===undefined?[]:[{peerId:item.peerId,requestId:item.requestId,pairedAt:item.cacheAt}])}
  pendingRevocations():PendingRevocation[]{return [...this.outbox.values()].map(v=>({...v,endpoint:{peerId:v.peerId,addresses:[...v.endpoint.addresses]}}))}
  private serialize<T>(work:()=>Promise<T>):Promise<T>{
    const task=this.writing.then(work);this.writing=task.catch(()=>undefined);return task
  }
  private async commit(next:Map<string,TrustedPeerView>,revoked=this.revoked,outbox=this.outbox):Promise<void>{
    await writeProtectedJson(this.path,{version:2,tenantId:this.binding.tenantId,deviceId:this.binding.deviceId,self:this.self,peers:[...next.values()],revoked:[...revoked.values()],outbox:[...outbox.values()]})
    this.peers=next;this.revoked=revoked;this.outbox=outbox
  }
  async put(peer:TrustedPeerView):Promise<void>{
    return this.serialize(async()=>{
      if(peer.peerId===this.self||!isConnectLabel(peer.label)||!isConnectRelationshipRole(peer.role)||!isConnectRequestId(peer.requestId)||!Number.isSafeInteger(peer.pairedAt)||peer.pairedAt<=0||(peer.consentPolicy!==undefined&&peer.consentPolicy!==CONNECT_CONSENT_POLICY))throw new Error('CONNECT_TRUST_INVALID')
      const old=this.peers.get(peer.peerId)
      if(this.isRevoked(peer.peerId,peer.requestId)||(old?.role&&(old.requestId!==peer.requestId||old.role!==peer.role||old.pairedAt!==peer.pairedAt)))throw new Error('CONNECT_ALREADY_PAIRED')
      if(!old?.role&&this.revoked.size+this.peers.size>=MAX_REVOKED_RELATIONSHIPS)throw new Error('CONNECT_REVOCATION_LIMIT')
      const next=new Map(this.peers);next.set(peer.peerId,{...normalizeEndpoint(peer),label:peer.label,pairedAt:peer.pairedAt,role:peer.role,requestId:peer.requestId,...(peer.consentPolicy!==undefined?{consentPolicy:peer.consentPolicy}:{})});await this.commit(next)
    })
  }
  // A revocation is scoped to one authenticated peer and one relationship ID.
  // Only a known relationship or a known pending request can create a remote tombstone.
  async revoke(id:string,requestId:string,notify: boolean,endpoint?:PendingRevocation['endpoint']):Promise<TrustedPeerView|undefined>{
    return this.serialize(async()=>{
      if(!isConnectPeerId(id)||id===this.self||!isConnectRequestId(requestId))throw new Error('CONNECT_TRUST_INVALID')
      const key=relationshipKey(id,requestId),old=this.peers.get(id),matching=old?.requestId===requestId?old:undefined
      if(!matching&&!endpoint&&!this.revoked.has(key))return undefined
      if(!matching&&this.revoked.has(key)&&(!notify||this.outbox.has(key)))return undefined
      const next=new Map(this.peers),revoked=new Map(this.revoked),outbox=new Map(this.outbox)
      if(matching)next.delete(id)
      if(!revoked.has(key)){
        if(revoked.size+next.size>=MAX_REVOKED_RELATIONSHIPS)throw new Error('CONNECT_REVOCATION_LIMIT')
        revoked.set(key,{peerId:id,requestId,...(matching?.role?{cacheAt:matching.pairedAt}:{})})
      }
      if(notify&&!outbox.has(key)){
        if(outbox.size>=MAX_PENDING_REVOCATIONS)throw new Error('CONNECT_REVOCATION_LIMIT')
        const target=matching??endpoint
        if(!target||target.peerId!==id)throw new Error('CONNECT_TRUST_INVALID')
        outbox.set(key,{peerId:id,requestId,endpoint:{peerId:target.peerId,addresses:[]}})
      }
      await this.commit(next,revoked,outbox);return matching
    })
  }
  async acknowledgeCleanup(id:string,requestId:string,pairedAt:number):Promise<void>{
    return this.serialize(async()=>{const key=relationshipKey(id,requestId),item=this.revoked.get(key);if(item?.cacheAt!==pairedAt)return;const revoked=new Map(this.revoked);revoked.set(key,{peerId:id,requestId});await this.commit(this.peers,revoked,this.outbox)})
  }
  async acknowledge(id:string,requestId:string):Promise<void>{
    return this.serialize(async()=>{const key=relationshipKey(id,requestId);if(!this.outbox.has(key))return;const outbox=new Map(this.outbox);outbox.delete(key);await this.commit(this.peers,this.revoked,outbox)})
  }
  async remove(id:string):Promise<void>{
    return this.serialize(async()=>{const peer=this.peers.get(id);if(peer?.requestId)throw new Error('CONNECT_TRUST_INVALID');const next=new Map(this.peers);next.delete(id);await this.commit(next)})
  }
}
