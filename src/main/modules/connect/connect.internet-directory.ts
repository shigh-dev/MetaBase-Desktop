// src/main/modules/connect/connect.internet-directory.ts
import { performance } from 'node:perf_hooks'
import type { ConnectHubAddress } from '../../../shared/contracts/connect/connect.network'
import { relayAddress } from '../../../shared/contracts/connect/connect.network'
import { HUB_HEARTBEAT_MS,HUB_LEASE_MS,HUB_REQUEST_TIMEOUT_MS,isHubReply,type HubRequest,type HubReply } from '../../../shared/contracts/connect/connect.rendezvous'
import type { ConnectEndpoint } from '../../../shared/contracts/connect/connect.transport'
import { deviceAlias } from './connect.relationship'
import type { ConnectProvisioningState } from '../../../shared/contracts/connect/connect.provisioning'
import type { EnrollmentRequest } from '../../../shared/contracts/connect/connect.enrollment'
import { requestHubEnrollment } from './connect.enrollment'
export interface HubLink { call(request:HubRequest,signal:AbortSignal):Promise<unknown>; hasReservation():boolean; connected():boolean; enroll?(request:EnrollmentRequest,signal:AbortSignal):Promise<unknown>; retryReservation?():Promise<void> }
export class ConnectInternetDirectory {
  private timer:ReturnType<typeof setTimeout>|undefined
  private lastReady=0
  private state:ConnectProvisioningState='connecting'
  private misses=0
  private readonly lifetime=new AbortController()
  private heartbeat:Promise<void>|undefined
  constructor(private readonly hub:ConnectHubAddress,private readonly self:string,private readonly link:HubLink){}
  start():void {if(!this.lifetime.signal.aborted&&!this.heartbeat&&!this.timer)this.tick()}
  private tick():void{
    if(this.lifetime.signal.aborted)return
    this.heartbeat=this.refresh().finally(()=>{
      this.heartbeat=undefined
      if(!this.lifetime.signal.aborted){this.timer=setTimeout(()=>{this.timer=undefined;this.tick()},this.ready()?HUB_HEARTBEAT_MS:Math.min(HUB_HEARTBEAT_MS,5000));this.timer.unref()}
    })
  }
  private async exchange(request:HubRequest,signal:AbortSignal):Promise<HubReply>{
    const bounded=AbortSignal.any([signal,this.lifetime.signal,AbortSignal.timeout(HUB_REQUEST_TIMEOUT_MS)])
    const reply=await this.link.call(request,bounded);bounded.throwIfAborted()
    if(!isHubReply(reply)||reply.state==='denied')throw new Error('CONNECT_DISCOVERY_FAILED')
    return reply
  }
  private async refresh():Promise<void>{
    try{
      // Enrollment carries no caller-supplied identity; Noise authenticates the installation.
      if(this.link.enroll&&!this.link.hasReservation()){
        const previous=this.state
        try{
          const result=await requestHubEnrollment(this.link.enroll,this.lifetime.signal)
          if(result.state!=='approved'){this.lastReady=0;this.misses=0;this.state=result.state==='pending'?'pending':result.state==='denied'?'denied':'connecting';return}
          this.state='approved'
          if(previous==='pending'||++this.misses>=2){this.misses=0;await this.link.retryReservation?.();return}
        }catch{this.lifetime.signal.throwIfAborted();/* Older private Hubs may not expose enrollment. Try the legacy registration. */}
      }
      const ready=this.link.hasReservation()
      const reply=await this.exchange({version:1,kind:'register',ready},this.lifetime.signal)
      this.lastReady=ready&&reply.state==='registered'&&this.link.hasReservation()?performance.now():0
      this.state='approved';if(this.lastReady)this.misses=0
    }catch{this.lastReady=0;this.state='unavailable'}
  }
  provisioning():ConnectProvisioningState{return this.state}
  ready():boolean{return !this.lifetime.signal.aborted&&this.lastReady>0&&performance.now()-this.lastReady<HUB_LEASE_MS&&this.link.connected()&&this.link.hasReservation()}
  async find(id:string,signal:AbortSignal):Promise<ConnectEndpoint>{
    const reply=await this.exchange({version:1,kind:'find',deviceId:id},signal)
    if(reply.state==='collision')throw new Error('CONNECT_ID_COLLISION')
    if(reply.state!=='found'||reply.peerId===this.self||reply.peerId===this.hub.peerId||deviceAlias(reply.peerId)!==id)throw new Error('CONNECT_UNREACHABLE')
    return {peerId:reply.peerId,addresses:[relayAddress(this.hub,reply.peerId)]}
  }
  stop():void{this.lifetime.abort();clearTimeout(this.timer);this.timer=undefined;this.lastReady=0}
}
