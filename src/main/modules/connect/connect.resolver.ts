// src/main/modules/connect/connect.resolver.ts
import { isConnectDeviceId } from '../../../shared/contracts/connect/connect.device-id'
import type { ConnectEndpoint } from '../../../shared/contracts/connect/connect.transport'
import { deviceAlias } from './connect.relationship'
import { normalizeEndpoint } from './connect.discovery'
type Find=(id:string,signal:AbortSignal)=>Promise<ConnectEndpoint>
export async function resolveConnectDevice(id:string,self:string,signal:AbortSignal,lan?:Find,internet?:Find,expectedPeer?:string):Promise<ConnectEndpoint>{
  if(!isConnectDeviceId(id))throw new Error('CONNECT_ID_INVALID')
  if(id===deviceAlias(self))throw new Error('CONNECT_SELF')
  const answers=await Promise.allSettled([...(lan?[lan(id,signal)]:[]),...(internet?[internet(id,signal)]:[])])
  signal.throwIfAborted()
  const peers=new Map<string,ConnectEndpoint>()
  for(const answer of answers){
    if(answer.status==='rejected'){
      if(answer.reason instanceof Error&&answer.reason.message==='CONNECT_ID_COLLISION')throw answer.reason
      continue
    }
    const v=normalizeEndpoint(answer.value)
    if(v.peerId===self||deviceAlias(v.peerId)!==id)throw new Error('CONNECT_ENDPOINT_INVALID')
    const previous=peers.get(v.peerId)
    peers.set(v.peerId,{peerId:v.peerId,addresses:[...new Set([...(previous?.addresses??[]),...v.addresses])].slice(0,16)})
  }
  if(peers.size>1)throw new Error('CONNECT_ID_COLLISION')
  const candidate=peers.values().next().value
  if(!candidate||(expectedPeer&&candidate.peerId!==expectedPeer)||!candidate.addresses.length)throw new Error('CONNECT_UNREACHABLE')
  return candidate
}
