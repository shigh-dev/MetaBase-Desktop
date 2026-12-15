// src/connect-hub/rate-limit.ts
import { performance } from 'node:perf_hooks'
interface Budget {since:number;count:number;active:number}
export class HubRateLimit {
  private readonly peers=new Map<string,Budget>()
  private active=0
  constructor(private readonly permitted:(peer:string)=>boolean,private readonly maxTracked=2048,private readonly maxActive=64,private readonly maxPerMinute=60){}
  acquire(peer:string):(()=>void)|null {
    if(!this.permitted(peer)||this.active>=this.maxActive)return null
    const now=performance.now();let b=this.peers.get(peer)
    if(!b){if(this.peers.size>=this.maxTracked){for(const [id,budget] of this.peers)if(!budget.active&&now-budget.since>=60_000)this.peers.delete(id);if(this.peers.size>=this.maxTracked)return null}b={since:now,count:0,active:0};this.peers.set(peer,b)}
    if(now-b.since>=60_000){b.since=now;b.count=0}
    if(b.count>=this.maxPerMinute||b.active>=2)return null
    b.count++;b.active++;this.active++
    let released=false;return ()=>{if(!released){released=true;b.active--;this.active--}}
  }
}
