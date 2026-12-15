// src/main/modules/connect/connect.route-selector.ts
import type { ConnectHubAddress } from '../../../shared/contracts/connect/connect.network'
import type { ConnectEndpoint } from '../../../shared/contracts/connect/connect.transport'
import { trustedRouteAddresses } from './connect.relay'
import { deviceAlias } from './connect.relationship'
export interface ExistingRoute<S>{direct:boolean;open(protocol:string,signal:AbortSignal):Promise<S>}
export interface RouteDialer<S>{
  connections(peerId:string):ExistingRoute<S>[]
  dial(addresses:string[],protocol:string,signal:AbortSignal,force:boolean):Promise<S>
  resolve(id:string,signal:AbortSignal,expectedPeer:string):Promise<ConnectEndpoint>
}
export async function selectConnectRoute<S>(target:ConnectEndpoint,protocol:string,signal:AbortSignal,hub:ConnectHubAddress|undefined,dialer:RouteDialer<S>,localHubAddress?:string):Promise<S>{
  signal.throwIfAborted()
  const existing=dialer.connections(target.peerId),usable=(endpoint:ConnectEndpoint)=>trustedRouteAddresses(endpoint,hub)
  const bounded=(ms:number)=>AbortSignal.any([signal,AbortSignal.timeout(ms)])
  const current=existing.find(c=>c.direct)
  if(current){try{return await current.open(protocol,bounded(2000))}catch{signal.throwIfAborted()}}
  const known=usable(target).filter(a=>!a.includes('/p2p-circuit'))
  if(known.length){try{return await dialer.dial(known,protocol,bounded(3000),existing.some(c=>!c.direct))}catch{signal.throwIfAborted()}}
  const relayed=hub?existing.find(c=>!c.direct):undefined
  if(relayed){try{return await relayed.open(protocol,bounded(2000))}catch{signal.throwIfAborted()}}
  const localize=(addresses:string[])=>hub&&localHubAddress?addresses.map(a=>a.startsWith(`${hub.address}/p2p-circuit`)?localHubAddress+a.slice(hub.address.length):a):addresses
  const knownRelays=usable(target).filter(a=>a.includes('/p2p-circuit'))
  if(knownRelays.length){try{return await dialer.dial(localize(knownRelays),protocol,bounded(4000),false)}catch{signal.throwIfAborted()}}
  let located:ConnectEndpoint|undefined
  try{located=await dialer.resolve(deviceAlias(target.peerId),bounded(6500),target.peerId)}catch(error){signal.throwIfAborted();if(error instanceof Error&&error.message==='CONNECT_ID_COLLISION')throw error}
  if(located&&located.peerId!==target.peerId)throw new Error('CONNECT_ENDPOINT_INVALID')
  if(located){const direct=usable(located).filter(a=>!a.includes('/p2p-circuit'));if(direct.length){try{return await dialer.dial(direct,protocol,bounded(3000),false)}catch{signal.throwIfAborted()}}}
  const relays=[...new Set([...usable(located??target),...usable(target)].filter(a=>a.includes('/p2p-circuit')))]
  if(relays.length)return dialer.dial(localize(relays),protocol,signal,false)
  throw new Error('CONNECT_UNREACHABLE')
}
