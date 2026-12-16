// src/main/modules/connect/connect.rate-limit.ts
import { performance } from 'node:perf_hooks'
// Local admission control applies to untrusted pairing requests only.
// Business read pages are serialized by the mailbox, not charged to a pairing budget.
export class ConnectRateLimit {
 private start=0
 private total=0
 private readonly peers=new Map<string,number>()
 allowPair(peerId:string):boolean{
  const now=performance.now()
  if(now-this.start>=60_000){this.start=now;this.total=0;this.peers.clear()}
  if(this.total>=60)return false
  const count=this.peers.get(peerId)??0
  if(count>=12)return false
  this.total++;this.peers.set(peerId,count+1);return true
 }
}
