// src/main/modules/connect/connect.runtime.ts
import { dirname,join } from 'node:path'
import { assertConsentPolicy,consentDatasets } from './connect.consent'
import type { PairDenial } from '../../../shared/contracts/connect/connect.pairing'
import { CONNECT_CONSENT_POLICY } from '../../../shared/contracts/connect/connect.consent'
import { ConnectSnapshots } from './connect.snapshot'
import { ConnectSync } from './connect.sync'
import type { ConnectDataset } from '../../../shared/contracts/connect/connect.datasets'
import { exportConnectPage, exportBranchBusiness } from './connect.export'
import type { ConnectExportRequest } from '../../../shared/contracts/connect/connect.export'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { AuthenticatedContext } from '../auth/auth.session'
import { isRecoveryPending } from '../backup/recovery/recovery.gate'
import type { ConnectStatus,ConnectPeerHealth,TrustedPeerView } from '../../../shared/contracts/connect/connect.transport'
import { connectPaths } from './connect.paths'
import { loadConnectSeed,loadExistingConnectSeed } from './connect.identity'
import { createConnectTransport } from './connect.libp2p'
import type { ConnectTransport } from './connect.transport'
import { ConnectStore } from './connect.store'
import { ConnectPairing } from './connect.pairing'
import { startHostedHub } from './connect.hub-host'
import { loadConnectNetworkConfig } from './connect.network-config'
import { configureNetwork,networkAdminView,listHostedDevices,decideHostedDevice } from './connect.network-manager'
import type { HubService } from '../../../connect-hub/service'
import type { NetworkSetup,HubDecision,NetworkCopy } from '../../../shared/contracts/connect/connect.network-control'
import { assertConnectSession } from './connect.auth'
import { bindConnectSession, matchesConnectSession, type ConnectSession } from './connect.session'
import { handleConnectControl } from './connect.gateway'
import { reconcileBeforePair,sendRevocation } from './connect.reconcile'
import { connectAudit } from './connect.audit'
import { connectLabel } from './connect.label'
import { clipboard } from 'electron'
import { deviceAlias,canReadPeer,canShareWith } from './connect.relationship'
import { ConnectCache } from './connect.cache'
import type { BranchWorkspacePageRequest, BranchWorkspaceView } from '../../../shared/contracts/connect/connect.workspace'
import { closeBranchWindowsForPeer } from './connect.window-session'
import { queryBranchBusiness, queryBranchSummary } from './connect.business-query'
import type { BranchBusinessQuery, BranchBusinessExportRequest } from '../../../shared/contracts/connect/connect.business'
interface Active {
  binding:ConnectSession
  transport:ConnectTransport
  store:ConnectStore
  pairing:ConnectPairing
  snapshots:ConnectSnapshots
  sync:ConnectSync
  label:string
  health:Map<string,ConnectPeerHealth>
  retryCursor:number
  pairOutcome?:'trusted'|'denied'|'expired'
  pairReason?:PairDenial
  hub?:HubService
  hostError:boolean
}
class ConnectRuntime {
  private active:Active|null=null
  private epoch=0
  private operation:Promise<unknown>|null=null
  private stopping:Promise<void>|null=null
  private shutdownFault=false
  private timer:ReturnType<typeof setTimeout>|null=null
  private watchdog:Promise<void>|null=null
  private async exclusive<T>(work:()=>Promise<T>):Promise<T> {
    if(this.shutdownFault||this.operation||this.stopping||isRecoveryPending()) throw new RpcFault('BUSY')
    const pending=Promise.resolve().then(work);this.operation=pending
    try{return await pending}finally{if(this.operation===pending)this.operation=null}
  }
  private async assertActive(state:Active):Promise<void> {
    if(this.active!==state || isRecoveryPending()) throw new RpcFault('ACCESS_DENIED')
    await assertConnectSession(state.binding)
    if(this.active!==state || isRecoveryPending()) throw new RpcFault('ACCESS_DENIED')
  }
  private current(senderId:number,actor:AuthenticatedContext):Active {
    const state=this.active
    if(!state || !matchesConnectSession(state.binding,senderId,actor)) throw new RpcFault('ACCESS_DENIED')
    return state
  }
  private schedule(state:Active):void {
    if(this.active!==state)return
    this.timer=setTimeout(()=>{
      this.timer=null
      const check=this.assertActive(state).then(async()=>{
        const peer=state.pairing.pendingOutgoing()[0]
        if(peer&&!this.operation&&!this.stopping&&this.active===state){
          try { await this.exclusive(()=>this.confirmPeer(state,peer.peerId)) } catch { connectAudit('failed') }
        }
        if(!this.operation&&!this.stopping&&this.active===state&&state.store.pendingCleanup().length){
          try{await this.exclusive(()=>this.cleanRevoked(state))}catch{connectAudit('failed')}
        }
        if(!this.stopping&&this.active===state){
          const pending=state.store.pendingRevocations()
          if(pending.length){
            const item=pending[state.retryCursor++%pending.length]
            try{await sendRevocation(state.store,state.transport,item.endpoint,item.requestId,()=>this.assertActive(state))}catch{connectAudit('failed')}
          }
        }
        this.schedule(state)
      }).catch(()=>{setImmediate(()=>{if(this.active===state)void this.stop().catch(()=>connectAudit('failed'))})})
      this.watchdog=check
      void check.finally(()=>{if(this.watchdog===check)this.watchdog=null})
    },state.pairing.pendingOutgoing().length?4000:15_000)
    this.timer.unref()
  }
  async start(senderId:number,actor:AuthenticatedContext,listen:boolean):Promise<ConnectStatus> {
    return this.exclusive(async()=>{
      if(this.active)throw new RpcFault('CONFLICT')
      if(!listen)throw new RpcFault('INVALID_PAYLOAD')
      const epoch=this.epoch,binding=bindConnectSession(senderId,actor)
      await assertConnectSession(binding)
      const paths=await connectPaths(binding),seed=await loadConnectSeed(paths.identity,binding)
      let transport:ConnectTransport|undefined,host:HubService|undefined,hostError=false
      let state:Active|undefined
      try {
        const root=dirname(paths.trust),network=await loadConnectNetworkConfig(join(root,'network.json'))
        if(network.hostPort!==undefined){try{host=await startHostedHub(root,network)}catch{hostError=true;connectAudit('failed')}}
        await assertConnectSession(binding)
        transport=await createConnectTransport(seed,listen,async(peerId,request)=>{
          if(!state)throw new RpcFault('ACCESS_DENIED')
          const current=state
          return handleConnectControl(peerId,request,current.store,current.pairing,()=>this.assertActive(current),current.snapshots,current.transport.endpoint().peerId,current.label,peer=>this.invalidateRelationship(current,peer))
        },join(dirname(paths.trust),'network.json'))
        const store=await ConnectStore.open(paths.trust,binding,transport.endpoint().peerId)
        await assertConnectSession(binding)
        if(this.epoch!==epoch || isRecoveryPending())throw new RpcFault('BUSY')
        await ConnectSnapshots.cleanAbandoned(root)
        if(this.epoch!==epoch||isRecoveryPending())throw new RpcFault('BUSY')
        state={binding,transport,store,pairing:new ConnectPairing(),snapshots:new ConnectSnapshots(root,binding.tenantId),sync:new ConnectSync(root,binding.userId,transport),label:connectLabel(binding),health:new Map(),retryCursor:0,hub:host,hostError};this.active=state
        this.schedule(state);connectAudit('started');return this.view(state)
      }catch(error){await Promise.allSettled([transport?.stop(),host?.stop()]).then(results=>{if(results.some(x=>x.status==='rejected'))this.shutdownFault=true});throw error}finally{seed.fill(0)}
    })
  }
  private view(state:Active):ConnectStatus {if(state.pairing.consumeExpired())state.pairOutcome='expired';return {running:true,network:state.transport.network?.(),shortId:deviceAlias(state.transport.endpoint().peerId),endpoint:state.transport.endpoint(),peers:state.store.list(),pending:state.pairing.pending(),outgoing:state.pairing.pendingOutgoing(),label:state.label,health:[...state.health.values()].map(h=>({...h})),pendingRevocations:state.store.pendingRevocations().length,...(state.pairOutcome?{pairOutcome:state.pairOutcome}:{}) ,...(state.pairReason?{pairReason:state.pairReason}:{})}}
  async status(senderId:number,actor:AuthenticatedContext):Promise<ConnectStatus> {
    if(this.active)return this.view(this.current(senderId,actor))
    const binding=bindConnectSession(senderId,actor),epoch=this.epoch
    await assertConnectSession(binding)
    const paths=await connectPaths(binding)
    const saved=await this.savedIdentity(paths,binding)
    await assertConnectSession(binding)
    if(this.epoch!==epoch||this.active||this.stopping)throw new RpcFault('BUSY')
    return {running:false,endpoint:null,peers:saved.peers,pending:[],outgoing:[],...(saved.shortId?{shortId:saved.shortId}:{})}
  }
  private async savedIdentity(paths:{identity:string;trust:string},binding:ConnectSession):Promise<{peers:ReturnType<ConnectStore['list']>;shortId?:string}> {
    const history=await ConnectStore.history(paths.trust,binding),seed=await loadExistingConnectSeed(paths.identity,binding)
    if(!seed){if(history.length)throw new Error('CONNECT_IDENTITY_INVALID');return {peers:[]}}
    try{
      const [{generateKeyPairFromSeed},{peerIdFromPrivateKey}]=await Promise.all([import('@libp2p/crypto/keys'),import('@libp2p/peer-id')])
      const key=await generateKeyPairFromSeed('Ed25519',seed),self=peerIdFromPrivateKey(key).toString()
      return {shortId:deviceAlias(self),peers:(await ConnectStore.open(paths.trust,binding,self)).list()}
    }finally{seed.fill(0)}
  }
  private async savedPeers(paths:{identity:string;trust:string},binding:ConnectSession){return (await this.savedIdentity(paths,binding)).peers}
  private setHealth(s:Active,id:string,state:ConnectPeerHealth['state']):void {
    if(s.store.has(id))s.health.set(id,{peerId:id,state,checkedAt:Date.now()})
  }
  async stopOwner(senderId:number,actor:AuthenticatedContext):Promise<void>{if(this.active)this.current(senderId,actor);else if(this.operation)throw new RpcFault('BUSY');await this.stop()}
  stop():Promise<void> {
    if(this.stopping)return this.stopping
    this.epoch++
    const state=this.active;this.active=null
    if(this.timer){clearTimeout(this.timer);this.timer=null}
    state?.pairing.clear()
    const pending=this.operation,watchdog=this.watchdog
    const closing=Promise.resolve().then(async()=>{
      const closed=Promise.resolve().then(()=>state?.transport.stop())
      const snapshots=Promise.resolve().then(()=>state?.snapshots.stop())
      const host=Promise.resolve().then(()=>state?.hub?.stop())
      const results=await Promise.allSettled([closed,pending,watchdog,snapshots,host])
      await state?.sync.cancel(false)
      if(state)await this.cleanRevoked(state).catch(()=>connectAudit('failed'))
      if(state)connectAudit('stopped')
      for(const i of [0,3,4]){const result=results[i];if(result.status==='rejected'){this.shutdownFault=true;throw result.reason}}
    })
    this.stopping=closing
    void closing.then(()=>{if(this.stopping===closing)this.stopping=null},()=>{if(this.stopping===closing)this.stopping=null})
    return closing
  }
  private perform<T>(senderId:number,actor:AuthenticatedContext,work:(s:Active)=>Promise<T>):Promise<T>{
    return this.exclusive(async()=>{const state=this.current(senderId,actor);await this.assertActive(state);const result=await work(state);await this.assertActive(state);return result})
  }
  private async networkScope(senderId:number,actor:AuthenticatedContext){
    if(this.active)this.current(senderId,actor)
    const binding=bindConnectSession(senderId,actor);await assertConnectSession(binding)
    const paths=await connectPaths(binding);await assertConnectSession(binding)
    if(this.active)this.current(senderId,actor)
    return {binding,paths,root:dirname(paths.trust)}
  }
  private async publicIdentity(paths:{identity:string;trust:string},binding:ConnectSession,create=false):Promise<string|null>{
    let seed=await loadExistingConnectSeed(paths.identity,binding)
    if(!seed&&create){if((await ConnectStore.history(paths.trust,binding)).length)throw new Error('CONNECT_IDENTITY_INVALID');seed=await loadConnectSeed(paths.identity,binding)}
    if(!seed)return null
    try{const [{generateKeyPairFromSeed},{peerIdFromPrivateKey}]=await Promise.all([import('@libp2p/crypto/keys'),import('@libp2p/peer-id')]);return peerIdFromPrivateKey(await generateKeyPairFromSeed('Ed25519',seed)).toString()}finally{seed.fill(0)}
  }
  async networkStatus(senderId:number,actor:AuthenticatedContext){
    const {binding,paths,root}=await this.networkScope(senderId,actor),state=this.active
    const self=state?.transport.endpoint().peerId??await this.publicIdentity(paths,binding)
    const result=await networkAdminView(root,self,!!state?.hub,state?.hostError??false);await assertConnectSession(binding);if(this.active!==state)throw new RpcFault('BUSY');return result
  }
  networkConfigure(senderId:number,actor:AuthenticatedContext,q:NetworkSetup){return this.exclusive(async()=>{
    if(this.active)throw new RpcFault('CONFLICT')
    const {binding,paths,root}=await this.networkScope(senderId,actor),epoch=this.epoch
    const authorize=async()=>{await assertConnectSession(binding);if(this.epoch!==epoch||this.active||this.stopping||isRecoveryPending())throw new RpcFault('BUSY')}
    const self=q.mode==='host'?await this.publicIdentity(paths,binding,true):'';if(q.mode==='host'&&!self)throw new RpcFault('UNAVAILABLE')
    await configureNetwork(root,q,self??'',authorize);await authorize();return {saved:true}
  })}
  async networkDevices(senderId:number,actor:AuthenticatedContext,offset:number){const {binding,root}=await this.networkScope(senderId,actor);const result=await listHostedDevices(root,offset);await assertConnectSession(binding);return result}
  networkDecide(senderId:number,actor:AuthenticatedContext,q:HubDecision){return this.exclusive(async()=>{const {binding,root}=await this.networkScope(senderId,actor),epoch=this.epoch;const authorize=async()=>{await assertConnectSession(binding);if(this.epoch!==epoch||isRecoveryPending())throw new RpcFault('BUSY')};await decideHostedDevice(root,q,authorize);await authorize();return {saved:true}})}
  async networkCopy(senderId:number,actor:AuthenticatedContext,q:NetworkCopy){const view=await this.networkStatus(senderId,actor),value=q.value==='hub'?view.hubAddress:view.localPeerId;if(!value)throw new RpcFault('CONFLICT');clipboard.writeText(value);return {copied:true}}
  async invite(senderId:number,actor:AuthenticatedContext):Promise<{copied:true}>{
    const status=await this.status(senderId,actor);if(!status.shortId)throw new Error('CONNECT_NO_ADDRESS')
    try{clipboard.writeText(status.shortId)}catch{throw new Error('CONNECT_CLIPBOARD_FAILED')}return {copied:true}
  }
  pair(senderId:number,actor:AuthenticatedContext,id:string):Promise<{state:string;peerId:string}>{
    return this.perform(senderId,actor,async s=>{
      if(id===deviceAlias(s.transport.endpoint().peerId))throw new Error('CONNECT_SELF')
      delete s.pairOutcome;delete s.pairReason
      const target=await s.transport.find(id)
      if(s.store.list().some(peer=>peer.shortId===id&&peer.peerId!==target.peerId))throw new Error('CONNECT_ID_COLLISION')
      const p=s.pairing.begin(target);connectAudit('requested')
      try{
        await reconcileBeforePair(s.store,s.transport,target,()=>this.assertActive(s),peer=>this.invalidateRelationship(s,peer))
        if(s.pairing.getOutgoing(target.peerId)?.requestId!==p.requestId)return {state:'pending',peerId:target.peerId}
        await this.cleanRevoked(s)
      }catch(e){s.pairing.clearRequest(target.peerId,p.requestId);throw e}
      try{
        const ticket=await s.transport.request(target,{version:1,kind:'pair-challenge',requestId:p.requestId,targetId:id})
        await this.assertActive(s)
        if(s.pairing.getOutgoing(target.peerId)?.requestId!==p.requestId)return {state:'pending',peerId:target.peerId}
        const reply=ticket.state==='challenge'&&ticket.requestId===p.requestId?await s.transport.request(target,{version:1,kind:'pair',requestId:p.requestId,challenge:ticket.challenge,targetId:id,label:s.label,endpoint:s.transport.endpoint()}):ticket
        await this.assertActive(s)
        if(s.pairing.getOutgoing(target.peerId)?.requestId!==p.requestId)return {state:'pending',peerId:target.peerId}
        if(reply.state==='pending'||reply.state==='trusted'){if(reply.label)s.pairing.updateOutgoing(target.peerId,reply.label);if(reply.state==='trusted')await this.persistOutgoing(s,target.peerId)}
        else {if(reply.state!=='denied')throw new RpcFault('UNAVAILABLE');await s.store.revoke(target.peerId,p.requestId,false,p);s.pairing.clearRequest(target.peerId,p.requestId);s.pairOutcome='denied';s.pairReason=reply.reason}
        return {state:reply.state,peerId:target.peerId}
      }catch(e){/* delivery may be uncertain; bounded status polling or cancellation reconciles it */throw e}
    })
  }
  approve(senderId:number,actor:AuthenticatedContext,id:string,requestId:string,consentPolicy:string):Promise<{approved:true}>{
    return this.perform(senderId,actor,async s=>{
      const peer=s.pairing.getIncoming(id);if(!peer?.requestId||peer.requestId!==requestId||s.store.get(id)?.role||s.store.isRevoked(id,requestId))throw new RpcFault('CONFLICT')
      assertConsentPolicy(consentPolicy)
      await this.cleanRevoked(s);await s.snapshots.stop();await s.sync.purge(s.store.get(id));await this.assertActive(s)
      if(!s.pairing.claim(id,peer.requestId))throw new RpcFault('CONFLICT')
      try{await s.store.put({peerId:peer.peerId,addresses:peer.addresses,label:peer.label,pairedAt:Date.now(),role:'branch',requestId:peer.requestId,consentPolicy:CONNECT_CONSENT_POLICY});s.pairing.finish(id)}catch(error){s.pairing.release(id);throw error}
      connectAudit('approved');return {approved:true}
    })
  }
  private async persistOutgoing(s:Active,id:string):Promise<void>{
    const peer=s.pairing.getOutgoing(id);if(!peer?.requestId)throw new RpcFault('CONFLICT')
    await this.assertActive(s);await this.cleanRevoked(s);await s.sync.purge(s.store.get(id));await this.assertActive(s)
    if(s.pairing.getOutgoing(id)?.requestId!==peer.requestId||s.store.isRevoked(id,peer.requestId))throw new RpcFault('CONFLICT')
    await s.store.put({peerId:peer.peerId,addresses:peer.addresses,label:peer.label,pairedAt:Date.now(),role:'owner',requestId:peer.requestId})
    if(s.store.get(id)?.requestId!==peer.requestId)throw new RpcFault('CONFLICT')
    s.pairing.clearRequest(id,peer.requestId);s.pairOutcome='trusted';delete s.pairReason;this.setHealth(s,id,'reachable');connectAudit('confirmed')
  }
  private async confirmPeer(s:Active,id:string):Promise<{state:string}>{
    await this.assertActive(s);const peer=s.pairing.getOutgoing(id)
    if(!peer?.requestId){if(s.store.get(id)?.role)return {state:'trusted'};throw new RpcFault('CONFLICT')}
    const reply=await s.transport.request(peer,{version:1,kind:'pair-status',requestId:peer.requestId})
    await this.assertActive(s)
    if(s.pairing.getOutgoing(id)?.requestId!==peer.requestId)return {state:'pending'}
    if(reply.state==='trusted'){if(reply.label)s.pairing.updateOutgoing(id,reply.label);await this.persistOutgoing(s,id)}
    else if(reply.state==='denied'){await s.store.revoke(id,peer.requestId,false,peer);s.pairing.clearRequest(id,peer.requestId);s.pairOutcome='denied';s.pairReason=reply.reason}
    else if(reply.state!=='pending')throw new RpcFault('UNAVAILABLE')
    return {state:reply.state}
  }
  confirm(senderId:number,actor:AuthenticatedContext,id:string):Promise<{state:string}>{return this.perform(senderId,actor,s=>this.confirmPeer(s,id))}
  cancelPair(senderId:number,actor:AuthenticatedContext,id:string,requestId:string):Promise<{cancelled:boolean;state?:string}>{
    return this.perform(senderId,actor,async s=>{
      const incoming=s.pairing.getIncoming(id);if(incoming?.requestId===requestId){await s.store.revoke(id,requestId,false,incoming);s.pairing.clearRequest(id,requestId);connectAudit('rejected');return {cancelled:true}}
      const outgoing=s.pairing.getOutgoing(id);if(!outgoing?.requestId||outgoing.requestId!==requestId)throw new RpcFault('CONFLICT')
      const reply=await s.transport.request(outgoing,{version:1,kind:'pair-cancel',requestId:outgoing.requestId});await this.assertActive(s)
      if(reply.state==='trusted'){await this.persistOutgoing(s,id);return {cancelled:false,state:'trusted'}}
      if(reply.state==='pending')throw new RpcFault('BUSY')
      if(reply.state!=='denied')throw new RpcFault('UNAVAILABLE')
      await s.store.revoke(id,requestId,false,outgoing);s.pairing.clearRequest(id,requestId);connectAudit('cancelled');return {cancelled:true}
    })
  }
  private invalidateRelationship(s:Active,peer:TrustedPeerView):void{
    closeBranchWindowsForPeer(s.binding.senderId,peer.peerId)
    s.health.delete(peer.peerId)
    if(peer.requestId)void s.snapshots.revokePeer(peer.peerId,peer.requestId).catch(()=>connectAudit('failed'))
    connectAudit('revoked')
  }
  private async cleanRevoked(s:Active):Promise<void>{
    for(const peer of s.store.pendingCleanup()){
      // Access was already removed durably; cleanup must not race an in-flight cache read.
      await s.sync.purge(peer)
      await s.store.acknowledgeCleanup(peer.peerId,peer.requestId,peer.pairedAt)
    }
  }
  revoke(senderId:number,actor:AuthenticatedContext,id:string,pairedAt:number,requestId:string|null):Promise<{revoked:true;remotePending:boolean;remoteConfirmed:boolean}>{
    return this.perform(senderId,actor,async s=>{
      const peer=s.store.get(id);if(!peer||peer.pairedAt!==pairedAt||(peer.requestId??null)!==requestId)throw new RpcFault('CONFLICT')
      if(peer.requestId)await s.store.revoke(id,peer.requestId,true,peer)
      else await s.store.remove(id)
      this.invalidateRelationship(s,peer);s.pairing.clearPeer(id)
      if(peer.requestId)await s.snapshots.revokePeer(id,peer.requestId).catch(()=>connectAudit('failed'))
      await this.cleanRevoked(s).catch(()=>connectAudit('failed'))
      if(peer.requestId)try{await sendRevocation(s.store,s.transport,peer,peer.requestId,()=>this.assertActive(s))}catch{connectAudit('revocation-pending')}
      await s.transport.disconnect(id).catch(()=>undefined)
      const remotePending=s.store.pendingRevocations().some(item=>item.peerId===id&&item.requestId===peer.requestId)
      return {revoked:true,remotePending,remoteConfirmed:!!peer.requestId&&!remotePending}
    })
  }
  private async assertRelationship(s:Active,peer:TrustedPeerView):Promise<void>{
    await this.assertActive(s)
    const current=s.store.get(peer.peerId)
    if(!current||current.requestId!==peer.requestId||current.pairedAt!==peer.pairedAt||current.role!==peer.role)throw new Error('CONNECT_ACCESS_DENIED')
  }
  probe(senderId:number,actor:AuthenticatedContext,id:string):Promise<{state:string}>{
    return this.perform(senderId,actor,async s=>{const peer=s.store.get(id);if(!peer?.role||!peer.requestId)throw new RpcFault('ACCESS_DENIED');try{const reply=await s.transport.request(peer,{version:1,kind:'probe',requestId:peer.requestId});await this.assertRelationship(s,peer);if(reply.state==='denied'){this.setHealth(s,id,'denied');closeBranchWindowsForPeer(senderId,id);await s.sync.purge(peer)}else this.setHealth(s,id,reply.state==='trusted'?'reachable':'unreachable');return {state:reply.state}}catch(e){if(s.health.get(id)?.state!=='denied')this.setHealth(s,id,'unreachable');throw e}})
  }
  share(senderId:number,actor:AuthenticatedContext,id:string,requestId:string,consentPolicy:string){
    return this.perform(senderId,actor,async s=>{
      assertConsentPolicy(consentPolicy)
      const peer=s.store.get(id)
      if(!peer||!canShareWith(peer)||peer.requestId!==requestId)throw new RpcFault('ACCESS_DENIED')
      if(peer.consentPolicy!==CONNECT_CONSENT_POLICY){
        await s.snapshots.stop();await this.assertActive(s)
        // Relationship and consent are committed in the same protected record.
        await s.store.put({...peer,consentPolicy:CONNECT_CONSENT_POLICY})
        connectAudit('approved')
      }
      return {datasets:consentDatasets(s.store.get(id))}
    })
  }
  shares(senderId:number,actor:AuthenticatedContext,id:string){return this.perform(senderId,actor,async s=>{if(!canShareWith(s.store.get(id)))throw new RpcFault('ACCESS_DENIED');return {datasets:consentDatasets(s.store.get(id))}})}
  syncBegin(senderId:number,actor:AuthenticatedContext,id:string){return this.perform(senderId,actor,async s=>{const peer=s.store.get(id);if(!peer||!canReadPeer(peer))throw new RpcFault('ACCESS_DENIED');try{const result=await s.sync.begin(peer,()=>this.assertRelationship(s,peer));this.setHealth(s,id,'reachable');return result}catch(e){this.noteSyncDenial(s,senderId,id,e);throw e}})}
  syncStep(senderId:number,actor:AuthenticatedContext,id:string){return this.perform(senderId,actor,async s=>{const peer=s.store.get(id);if(!peer||!canReadPeer(peer))throw new RpcFault('ACCESS_DENIED');try{return await s.sync.step(id,()=>this.assertRelationship(s,peer))}catch(e){this.noteSyncDenial(s,senderId,id,e);await s.sync.cancel().catch(()=>connectAudit('failed'));throw e}})}
  private noteSyncDenial(s:Active,senderId:number,id:string,error:unknown):void{
    if(error instanceof Error&&error.message==='CONNECT_ACCESS_DENIED'){
      this.setHealth(s,id,'denied');closeBranchWindowsForPeer(senderId,id)
    }
  }
  syncCancel(senderId:number,actor:AuthenticatedContext){return this.perform(senderId,actor,async s=>{await s.sync.cancel();return {cancelled:true}})}
  private cacheOperation<T>(senderId:number,actor:AuthenticatedContext,id:string,work:(cache:ConnectCache,peerLabel:string,authorize:()=>Promise<void>)=>Promise<T>,relationship?:{pairedAt:number;requestId:string}):Promise<T>{
    return this.exclusive(async()=>{
      const state=this.active,binding=bindConnectSession(senderId,actor),epoch=this.epoch
      if(state)this.current(senderId,actor)
      let selectedPeer:TrustedPeerView|undefined
      const authorize=async()=>{if(state){if(selectedPeer)await this.assertRelationship(state,selectedPeer);else await this.assertActive(state)}else{await assertConnectSession(binding);if(this.epoch!==epoch||this.active||isRecoveryPending())throw new RpcFault('ACCESS_DENIED')}}
      await authorize()
      const paths=await connectPaths(binding)
      const peer=state?state.store.get(id):(await this.savedPeers(paths,binding)).find(p=>p.peerId===id)
      if(!peer||!canReadPeer(peer)||(relationship&&(peer.pairedAt!==relationship.pairedAt||peer.requestId!==relationship.requestId)))throw new RpcFault('ACCESS_DENIED')
      selectedPeer=peer
      if(state?.health.get(id)?.state==='denied')throw new Error('CONNECT_ACCESS_DENIED')
      const cache=state?await state.sync.openCache(peer):await ConnectCache.open(dirname(paths.trust),binding.userId,peer.peerId,peer.pairedAt)
      try{await authorize();const result=await work(cache,peer.label,authorize);await authorize();return result}finally{cache.close()}
    })
  }
  workspaceInfo(senderId:number,actor:AuthenticatedContext,id:string,relationship:{pairedAt:number;requestId:string}):Promise<BranchWorkspaceView>{
    return this.cacheOperation(senderId,actor,id,async(cache,label)=>({label,deviceId:deviceAlias(id),...cache.workspaceSnapshot()}),relationship)
  }
  workspacePage(senderId:number,actor:AuthenticatedContext,id:string,relationship:{pairedAt:number;requestId:string},q:BranchWorkspacePageRequest){
    return this.cacheOperation(senderId,actor,id,async cache=>{
      const {info,revision}=cache.workspaceSnapshot()
      if(!info||revision!==q.revision||info.capturedAt!==q.capturedAt||info.receivedAt!==q.receivedAt||!info.datasets.includes(q.dataset))throw new RpcFault('CONNECT_CACHE_UNAVAILABLE')
      const page=cache.read(q.dataset,q.index)
      if(Date.now()>=info.expiresAt)throw new RpcFault('CONNECT_CACHE_UNAVAILABLE')
      return page
    },relationship)
  }
  workspaceBusiness(senderId:number,actor:AuthenticatedContext,id:string,relationship:{pairedAt:number;requestId:string},q:BranchBusinessQuery){
    return this.cacheOperation(senderId,actor,id,(cache,_label,authorize)=>queryBranchBusiness(cache,q,authorize),relationship)
  }
  workspaceSummary(senderId:number,actor:AuthenticatedContext,id:string,relationship:{pairedAt:number;requestId:string},revision:string){
    return this.cacheOperation(senderId,actor,id,(cache,_label,authorize)=>queryBranchSummary(cache,revision,authorize),relationship)
  }
  workspaceExport(ctx:RpcContext,parentId:number,actor:AuthenticatedContext,id:string,relationship:{pairedAt:number;requestId:string},request:BranchBusinessExportRequest,windowAuthorize:()=>Promise<void>){
    return this.cacheOperation(parentId,actor,id,(cache,label,authorize)=>exportBranchBusiness(ctx,cache,label,id,request,async()=>{await authorize();await windowAuthorize()}),relationship)
  }
  cacheInfo(senderId:number,actor:AuthenticatedContext,id:string){return this.cacheOperation(senderId,actor,id,async c=>({info:c.info()}))}
  cachePage(senderId:number,actor:AuthenticatedContext,id:string,dataset:ConnectDataset,index:number){return this.cacheOperation(senderId,actor,id,async c=>c.read(dataset,index))}
  exportPage(ctx:RpcContext,actor:AuthenticatedContext,q:ConnectExportRequest){return this.cacheOperation(ctx.senderId,actor,q.peerId,(c,label,authorize)=>exportConnectPage(ctx,c,label,q,authorize))}
}
export const connectRuntime=new ConnectRuntime()
