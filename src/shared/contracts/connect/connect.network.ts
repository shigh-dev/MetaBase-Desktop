// src/shared/contracts/connect/connect.network.ts
import type { ConnectProvisioningState } from './connect.provisioning'
import { isConnectPeerId } from './connect.protocol'

export interface ConnectNetworkView {
  readonly mode: 'lan' | 'hub-waiting' | 'hub-ready' | 'invalid'
  readonly lan: boolean
  readonly provisioning?:ConnectProvisioningState
}
export interface ConnectHubAddress { readonly address:string; readonly peerId:string }

// Pinned IPv4/TCP or DNS4/TLS/WebSocket. No arbitrary URLs or insecure public WS.
export function isHubWssAddress(value:unknown):boolean {
 if(typeof value!=='string'||value.length>120)return false
 const p=value.split('/');if(p.length!==7||p[0]!==''||p[1]!=='dns4'||p[3]!=='tcp'||p[4]!=='443'||p[5]!=='tls'||p[6]!=='ws')return false
 return p[2].length<=90&&p[2].includes('.')&&p[2].split('.').every(x=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(x))&&/[a-z]/.test(p[2].split('.').at(-1)??'')
}
export function isHubPort(v:unknown):v is number{return typeof v==='number'&&Number.isInteger(v)&&v>=1024&&v<=65535&&v!==47833&&v!==47834}
export function localHubDial(hub:ConnectHubAddress,port:number):string {
 if(!isHubPort(port))throw new Error('CONNECT_HUB_CONFIG_INVALID')
 return `/ip4/127.0.0.1/tcp/${port}${isHubWssAddress(hub.address.split('/p2p/')[0])?'/ws':''}/p2p/${hub.peerId}`
}

export function isHubBaseAddress(value:unknown): value is string {
  if(isHubWssAddress(value))return true
  if(typeof value!=='string'||value.length>64)return false
  const p=value.split('/')
  if(p.length!==5||p[0]!==''||p[1]!=='ip4'||p[3]!=='tcp'||! /^[1-9][0-9]{0,4}$/.test(p[4])||Number(p[4])>65535)return false
  const octets=p[2].split('.')
  if(octets.length!==4||octets.some(v=>! /^(0|[1-9][0-9]{0,2})$/.test(v)||Number(v)>255))return false
  const a=Number(octets[0]),b=Number(octets[1])
  return a>0&&a<224&&a!==127&&!(a===169&&b===254)
}
export function parseHubAddress(value:unknown):ConnectHubAddress {
  if(typeof value!=='string'||value.length>182)throw new Error('CONNECT_HUB_CONFIG_INVALID')
  const p=value.split('/p2p/')
  if(p.length!==2||!isHubBaseAddress(p[0])||!isConnectPeerId(p[1]))throw new Error('CONNECT_HUB_CONFIG_INVALID')
  return {address:value,peerId:p[1]}
}
export function relayAddress(hub:ConnectHubAddress,peerId:string):string {
  if(!isConnectPeerId(peerId)||peerId===hub.peerId)throw new Error('CONNECT_ENDPOINT_INVALID')
  return `${hub.address}/p2p-circuit/p2p/${peerId}`
}
export function parseRelayAddress(address:string,peerId:string):ConnectHubAddress|null {
  const parts=address.split('/p2p-circuit/p2p/')
  if(parts.length!==2||parts[1]!==peerId||!isConnectPeerId(peerId))return null
  try{const hub=parseHubAddress(parts[0]);return hub.peerId!==peerId?hub:null}catch{return null}
}

// The packaged WAN default must not contain documentation, private or CGNAT IPv4.
export function isPublicHubAddress(value:unknown):value is string {
  if(!isHubBaseAddress(value))return false
  if(isHubWssAddress(value))return true
  const [a,b,c]=value.split('/')[2].split('.').map(Number)
  return !(a===10||a===100&&b>=64&&b<=127||a===172&&b>=16&&b<=31||a===192&&b===168||a===192&&b===0&&c<=2||a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113)
}
