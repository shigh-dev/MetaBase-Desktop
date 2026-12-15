// src/main/modules/connect/connect.relay.ts
import { parseRelayAddress,type ConnectHubAddress } from '../../../shared/contracts/connect/connect.network'
import type { ConnectEndpoint } from '../../../shared/contracts/connect/connect.transport'

export function allowRelayDial(hub:ConnectHubAddress|undefined,address:string,localAddress?:string):boolean {
  if(!address.includes('/p2p-circuit'))return true
  return !!hub&&[hub.address,...(localAddress?[localAddress]:[])].some(base=>address===`${base}/p2p-circuit`||address.startsWith(`${base}/p2p-circuit/p2p/`))
}
export function trustedRouteAddresses(endpoint:ConnectEndpoint,hub?:ConnectHubAddress):string[]{
  return endpoint.addresses.filter(address=>!address.includes('/p2p-circuit')||!!hub&&parseRelayAddress(address,endpoint.peerId)?.address===hub.address)
}
export function pinnedRelayFilter(hub:ConnectHubAddress|undefined){
  const seen=new Set<string>()
  type Peer={toString():string}
  return {has:(peer:Peer)=>peer.toString()!==hub?.peerId||seen.has(peer.toString()),add:(peer:Peer)=>{if(peer.toString()===hub?.peerId)seen.add(peer.toString())},remove:(peer:Peer)=>{seen.delete(peer.toString())}}
}
export function hasHubReservation(hub:ConnectHubAddress|undefined,self:string,addresses:readonly string[]):boolean {
  if(!hub||hub.peerId===self)return false
  return addresses.some(address=>{
    const full=address.endsWith(`/p2p/${self}`)?address:`${address}/p2p/${self}`
    return full.endsWith(`/p2p/${hub.peerId}/p2p-circuit/p2p/${self}`)
  })
}
