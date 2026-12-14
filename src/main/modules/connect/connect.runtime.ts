// src/main/modules/connect/connect.runtime.ts
import { dirname,join } from 'node:path'
import { ConnectShares } from './connect.share'
import { ConnectSnapshots } from './connect.snapshot'
import { ConnectSync } from './connect.sync'
import type { ConnectDataset } from '../../../shared/contracts/connect/connect.datasets'
import { exportConnectPage } from './connect.export'
import type { ConnectExportRequest } from '../../../shared/contracts/connect/connect.export'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { AuthenticatedContext } from '../auth/auth.session'
import { isRecoveryPending } from '../backup/recovery/recovery.gate'
import type { ConnectStatus,ConnectPeerHealth } from '../../../shared/contracts/connect/connect.transport'
import { connectPaths } from './connect.paths'
import { loadConnectSeed,loadExistingConnectSeed } from './connect.identity'
import { createConnectTransport } from './connect.libp2p'
import type { ConnectTransport } from './connect.transport'
import { ConnectStore } from './connect.store'
import { ConnectPairing } from './connect.pairing'
import { assertConnectSession } from './connect.auth'
import { bindConnectSession, matchesConnectSession, type ConnectSession } from './connect.session'
import { handleConnectControl } from './connect.gateway'
import { connectAudit } from './connect.audit'
import { connectLabel } from './connect.label'
import { clipboard } from 'electron'
import { deviceAlias,canReadPeer,canShareWith } from './connect.relationship'
import { ConnectCache } from './connect.cache'
interface Active {
  binding:ConnectSession
  transport:ConnectTransport
  store:ConnectStore
  pairing:ConnectPairing
  shares:ConnectShares
  snapshots:ConnectSnapshots
  sync:ConnectSync
  label:string
  health:Map<string,ConnectPeerHealth>
  pairOutcome?:'trusted'|'denied'|'expired'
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
      let transport:ConnectTransport|undefined
      let state:Active|undefined
      try {
        transport=await createConnectTransport(seed,listen,async(peerId,request)=>{
          if(!state)throw new RpcFault('ACCESS_DENIED')
          const current=state
          return handleConnectControl(peerId,request,current.store,current.pairing,()=>this.assertActive(current),current.shares,current.snapshots,current.transport.endpoint().peerId,current.label)
        })
        const store=await ConnectStore.open(paths.trust,binding,transport.endpoint().peerId)
        await assertConnectSession(binding)
        if(this.epoch!==epoch || isRecoveryPending())throw new RpcFault('BUSY')
        const root=dirname(paths.trust)
        await ConnectSnapshots.cleanAbandoned(root)
        const shares=await ConnectShares.open(join(root,'shares.dat'),binding)
        if(this.epoch!==epoch||isRecoveryPending())throw new RpcFault('BUSY')
        state={binding,transport,store,pairing:new ConnectPairing(),shares,snapshots:new ConnectSnapshots(root,binding.tenantId),sync:new ConnectSync(root,binding.userId,transport),label:connectLabel(binding),health:new Map()};this.active=state
        this.schedule(state);connectAudit('started');return this.view(state)
      }catch(error){await transport?.stop().catch(()=>{this.shutdownFault=true});throw error}finally{seed.fill(0)}
    })
  }
  private view(state:Active):ConnectStatus {if(state.pairing.consumeExpired())state.pairOutcome='expired';return {running:true,shortId:deviceAlias(state.transport.endpoint().peerId),endpoint:state.transport.endpoint(),peers:state.store.list(),pending:state.pairing.pending(),outgoing:state.pairing.pendingOutgoing(),label:state.label,health:[...state.health.values()].map(h=>({...h})),...(state.pairOutcome?{pairOutcome:state.pairOutcome}:{})}}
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
      const results=await Promise.allSettled([closed,pending,watchdog,snapshots])
      await state?.sync.cancel(false)
      if(state)connectAudit('stopped')
      for(const i of [0,3]){const result=results[i];if(result.status==='rejected'){this.shutdownFault=true;throw result.reason}}
    })
    this.stopping=closing
    void closing.then(()=>{if(this.stopping===closing)this.stopping=null},()=>{if(this.stopping===closing)this.stopping=null})
    return closing
  }
  private perform<T>(senderId:number,actor:AuthenticatedContext,work:(s:Active)=>Promise<T>):Promise<T>{
    return this.exclusive(async()=>{const state=this.current(senderId,actor);await this.assertActive(state);const result=await work(state);await this.assertActive(state);return result})
  }
  async invite(senderId:number,actor:AuthenticatedContext):Promise<{copied:true}>{
    const status=await this.status(senderId,actor);if(!status.shortId)throw new Error('CONNECT_NO_ADDRESS')
    try{clipboard.writeText(status.shortId)}catch{throw new Error('CONNECT_CLIPBOARD_FAILED')}return {copied:true}
  }
  pair(senderId:number,actor:AuthenticatedContext,id:string):Promise<{state:string;peerId:string}>{
    return this.perform(senderId,actor,async s=>{
      if(id===deviceAlias(s.transport.endpoint().peerId))throw new Error('CONNECT_SELF')
      delete s.pairOutcome
      const target=await s.transport.find(id)
      if(s.store.list().some(peer=>peer.shortId===id&&peer.peerId!==target.peerId))throw new Error('CONNECT_ID_COLLISION')
      if(s.store.get(target.peerId)?.role)throw new Error('CONNECT_ALREADY_PAIRED')
      const p=s.pairing.begin(target);connectAudit('requested')
      try{
        const reply=await s.transport.request(target,{version:1,kind:'pair',requestId:p.requestId,targetId:id,label:s.label,endpoint:s.transport.endpoint()})
        await this.assertActive(s)
        if(reply.state==='pending'||reply.state==='trusted'){if(reply.label)s.pairing.updateOutgoing(target.peerId,reply.label);if(reply.state==='trusted')await this.persistOutgoing(s,target.peerId)}
        else {s.pairing.clearPeer(target.peerId);if(reply.state!=='denied')throw new RpcFault('UNAVAILABLE');s.pairOutcome='denied'}
        return {state:reply.state,peerId:target.peerId}
      }catch(e){/* delivery may be uncertain; bounded status polling or cancellation reconciles it */throw e}
    })
  }
  approve(senderId:number,actor:AuthenticatedContext,id:string,requestId:string):Promise<{approved:true}>{
    return this.perform(senderId,actor,async s=>{
      const peer=s.pairing.getIncoming(id);if(!peer?.requestId||peer.requestId!==requestId||s.store.get(id)?.role==='owner')throw new RpcFault('CONFLICT')
      // No existing grant survives assignment of a new relationship.
      await s.shares.set(id,[]);await s.snapshots.stop();await s.sync.purge(s.store.get(id));await this.assertActive(s)
      if(!s.pairing.claim(id,peer.requestId))throw new RpcFault('CONFLICT')
      try{await s.store.put({peerId:peer.peerId,addresses:peer.addresses,label:peer.label,pairedAt:Date.now(),role:'branch',requestId:peer.requestId});s.pairing.finish(id)}catch(error){s.pairing.release(id);throw error}
      connectAudit('approved');return {approved:true}
    })
  }
  private async persistOutgoing(s:Active,id:string):Promise<void>{
    const peer=s.pairing.getOutgoing(id);if(!peer?.requestId)throw new RpcFault('CONFLICT')
    await this.assertActive(s);await s.shares.set(id,[]);await s.sync.purge(s.store.get(id));await this.assertActive(s)
    await s.store.put({peerId:peer.peerId,addresses:peer.addresses,label:peer.label,pairedAt:Date.now(),role:'owner',requestId:peer.requestId})
    s.pairing.clearPeer(id);s.pairOutcome='trusted';this.setHealth(s,id,'reachable');connectAudit('confirmed')
  }
  private async confirmPeer(s:Active,id:string):Promise<{state:string}>{
    await this.assertActive(s);const peer=s.pairing.getOutgoing(id)
    if(!peer?.requestId){if(s.store.get(id)?.role)return {state:'trusted'};throw new RpcFault('CONFLICT')}
    const reply=await s.transport.request(peer,{version:1,kind:'pair-status',requestId:peer.requestId})
    await this.assertActive(s)
    if(reply.state==='trusted'){if(reply.label)s.pairing.updateOutgoing(id,reply.label);await this.persistOutgoing(s,id)}
    else if(reply.state==='denied'){s.pairing.clearPeer(id);s.pairOutcome='denied'}
    else if(reply.state!=='pending')throw new RpcFault('UNAVAILABLE')
    return {state:reply.state}
  }
  confirm(senderId:number,actor:AuthenticatedContext,id:string):Promise<{state:string}>{return this.perform(senderId,actor,s=>this.confirmPeer(s,id))}
  cancelPair(senderId:number,actor:AuthenticatedContext,id:string,requestId:string):Promise<{cancelled:boolean;state?:string}>{
    return this.perform(senderId,actor,async s=>{
      const incoming=s.pairing.getIncoming(id);if(incoming?.requestId===requestId){s.pairing.reject(id,requestId);connectAudit('rejected');return {cancelled:true}}
      const outgoing=s.pairing.getOutgoing(id);if(!outgoing?.requestId||outgoing.requestId!==requestId)throw new RpcFault('CONFLICT')
      const reply=await s.transport.request(outgoing,{version:1,kind:'pair-cancel',requestId:outgoing.requestId});await this.assertActive(s)
      if(reply.state==='trusted'){await this.persistOutgoing(s,id);return {cancelled:false,state:'trusted'}}
      if(reply.state==='pending')throw new RpcFault('BUSY')
      if(reply.state!=='denied')throw new RpcFault('UNAVAILABLE')
      s.pairing.clearPeer(id);connectAudit('cancelled');return {cancelled:true}
    })
  }
  revoke(senderId:number,actor:AuthenticatedContext,id:string):Promise<{revoked:true}>{
    return this.perform(senderId,actor,async s=>{await s.shares.set(id,[]);await s.snapshots.stop();await s.sync.purge(s.store.get(id));await s.store.remove(id);s.health.delete(id);s.pairing.clearPeer(id);await s.transport.disconnect(id).catch(()=>undefined);connectAudit('revoked');return {revoked:true}})
  }
  probe(senderId:number,actor:AuthenticatedContext,id:string):Promise<{state:string}>{
    return this.perform(senderId,actor,async s=>{const peer=s.store.get(id);if(!peer?.role)throw new RpcFault('ACCESS_DENIED');try{const reply=await s.transport.request(peer,{version:1,kind:'probe'});await this.assertActive(s);if(reply.state==='denied'){this.setHealth(s,id,'denied');await s.sync.purge(peer)}else this.setHealth(s,id,reply.state==='trusted'?'reachable':'unreachable');return {state:reply.state}}catch(e){if(s.health.get(id)?.state!=='denied')this.setHealth(s,id,'unreachable');throw e}})
  }
  share(senderId:number,actor:AuthenticatedContext,id:string,datasets:ConnectDataset[]){return this.perform(senderId,actor,async s=>{if(!canShareWith(s.store.get(id)))throw new RpcFault('ACCESS_DENIED');await s.shares.set(id,datasets);await s.snapshots.stop();return {datasets:s.shares.get(id)}})}
  shares(senderId:number,actor:AuthenticatedContext,id:string){return this.perform(senderId,actor,async s=>{if(!canShareWith(s.store.get(id)))throw new RpcFault('ACCESS_DENIED');return {datasets:s.shares.get(id)}})}
  syncBegin(senderId:number,actor:AuthenticatedContext,id:string){return this.perform(senderId,actor,async s=>{const peer=s.store.get(id);if(!peer||!canReadPeer(peer))throw new RpcFault('ACCESS_DENIED');return s.sync.begin(peer,()=>this.assertActive(s))})}
  syncStep(senderId:number,actor:AuthenticatedContext,id:string){return this.perform(senderId,actor,async s=>{if(!canReadPeer(s.store.get(id)))throw new RpcFault('ACCESS_DENIED');try{return await s.sync.step(id,()=>this.assertActive(s))}catch(e){await s.sync.cancel();throw e}})}
  syncCancel(senderId:number,actor:AuthenticatedContext){return this.perform(senderId,actor,async s=>{await s.sync.cancel();return {cancelled:true}})}
  private cacheOperation<T>(senderId:number,actor:AuthenticatedContext,id:string,work:(cache:ConnectCache,peerLabel:string,authorize:()=>Promise<void>)=>Promise<T>):Promise<T>{
    return this.exclusive(async()=>{
      const state=this.active,binding=bindConnectSession(senderId,actor),epoch=this.epoch
      if(state)this.current(senderId,actor)
      const authorize=async()=>{if(state)await this.assertActive(state);else{await assertConnectSession(binding);if(this.epoch!==epoch||this.active||isRecoveryPending())throw new RpcFault('ACCESS_DENIED')}}
      await authorize()
      const paths=await connectPaths(binding)
      const peer=state?state.store.get(id):(await this.savedPeers(paths,binding)).find(p=>p.peerId===id)
      if(!peer||!canReadPeer(peer))throw new RpcFault('ACCESS_DENIED')
      if(state?.health.get(id)?.state==='denied')throw new Error('CONNECT_ACCESS_DENIED')
      const cache=state?await state.sync.openCache(peer):await ConnectCache.open(dirname(paths.trust),binding.userId,peer.peerId,peer.pairedAt)
      try{await authorize();const result=await work(cache,peer.label,authorize);await authorize();return result}finally{cache.close()}
    })
  }
  cacheInfo(senderId:number,actor:AuthenticatedContext,id:string){return this.cacheOperation(senderId,actor,id,async c=>({info:c.info()}))}
  cachePage(senderId:number,actor:AuthenticatedContext,id:string,dataset:ConnectDataset,index:number){return this.cacheOperation(senderId,actor,id,async c=>c.read(dataset,index))}
  exportPage(ctx:RpcContext,actor:AuthenticatedContext,q:ConnectExportRequest){return this.cacheOperation(ctx.senderId,actor,q.peerId,(c,label,authorize)=>exportConnectPage(ctx,c,label,q,authorize))}
}
export const connectRuntime=new ConnectRuntime()
