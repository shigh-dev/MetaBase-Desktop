// src/connect-hub/directory.ts
import { performance } from 'node:perf_hooks'
import { HUB_LEASE_MS,type HubRequest,type HubReply } from '../shared/contracts/connect/connect.rendezvous'
import type { HubEnrollment } from './enrollment'
export class HubDirectory {
  private readonly leases=new Map<string,number>()
  constructor(private readonly enrollment:HubEnrollment,private readonly connected:(peer:string)=>boolean,private readonly now=()=>performance.now()){}
  forget(peer:string):void{this.leases.delete(peer)}
  handle(peer:string,request:HubRequest):HubReply {
    if(!this.enrollment.permits(peer))return {version:1,state:'denied'}
    if(request.kind==='register'){
      if(request.ready)this.leases.set(peer,this.now()+HUB_LEASE_MS);else this.leases.delete(peer)
      return {version:1,state:'registered'}
    }
    const candidate=this.enrollment.resolve(request.deviceId)
    if(candidate===null)return {version:1,state:'collision'}
    if(!candidate||candidate===peer||!this.enrollment.permits(candidate)||!this.connected(candidate)||(this.leases.get(candidate)??0)<=this.now())return {version:1,state:'missing'}
    return {version:1,state:'found',peerId:candidate}
  }
}
