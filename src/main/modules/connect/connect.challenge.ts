// src/main/modules/connect/connect.challenge.ts
import { randomBytes,timingSafeEqual } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { isConnectRequestId } from '../../../shared/contracts/connect/connect.device-id'
import { isPairChallenge } from '../../../shared/contracts/connect/connect.pairing'
const TTL=60_000,MAX=128
interface Ticket {requestId:string;nonce:string;deadline:number}
export class ConnectChallenges {
  private readonly entries=new Map<string,Ticket>()
  constructor(private readonly now:()=>number=()=>performance.now()){}
  issue(peer:string,requestId:string):string|null {
    const now=this.now();for(const [id,t] of this.entries)if(t.deadline<=now)this.entries.delete(id)
    if(!isConnectRequestId(requestId)||(!this.entries.has(peer)&&this.entries.size>=MAX))return null
    const prior=this.entries.get(peer)
    if(prior?.requestId===requestId)return prior.nonce
    const nonce=randomBytes(32).toString('hex');this.entries.set(peer,{requestId,nonce,deadline:now+TTL});return nonce
  }
  consume(peer:string,requestId:string,nonce:string):boolean {
    const t=this.entries.get(peer)
    if(!t||t.requestId!==requestId||t.deadline<=this.now()||!isPairChallenge(nonce)||!timingSafeEqual(Buffer.from(t.nonce,'hex'),Buffer.from(nonce,'hex')))return false
    this.entries.delete(peer);return true
  }
  cancel(peer:string,requestId:string):void{if(this.entries.get(peer)?.requestId===requestId)this.entries.delete(peer)}
  clearPeer(peer:string):void{this.entries.delete(peer)}
  clear():void{this.entries.clear()}
}
