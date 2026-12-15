// src/connect-hub/enrollment.ts
import { deviceAlias } from '../main/modules/connect/connect.relationship'
import { HUB_MAX_ENROLLED } from '../shared/contracts/connect/connect.enrollment'
import { isConnectPeerId } from '../shared/contracts/connect/connect.protocol'
export class HubEnrollment {
 private aliases=new Map<string,string|null>()
 private allowed=new Set<string>()
 private readonly initial:Set<string>
 constructor(allowed:ReadonlySet<string>,private readonly self:string){this.initial=new Set(allowed);this.replace(new Set())}
 replace(dynamic:ReadonlySet<string>):string[]{
  const next=new Set([...this.initial,...dynamic]);if(next.has(this.self))throw new Error('HUB_CONFIG_SELF_ENROLLED')
  if(next.size>HUB_MAX_ENROLLED||![...next].every(isConnectPeerId))throw new Error('HUB_ENROLLMENT_LIMIT')
  const aliases=new Map<string,string|null>();for(const peer of next){const id=deviceAlias(peer);aliases.set(id,aliases.has(id)?null:peer)}
  const removed=[...this.allowed].filter(peer=>!next.has(peer));this.allowed=next;this.aliases=aliases;return removed
 }
 permits(peer:string):boolean{return this.allowed.has(peer)}
 resolve(id:string):string|null|undefined{return this.aliases.get(id)}
 get count():number{return this.allowed.size}
}
