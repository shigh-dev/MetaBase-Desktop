// src/main/modules/connect/connect.grants.ts
import type { ConnectStore } from './connect.store'
import type { ConnectPairing } from './connect.pairing'
import type { ConnectReply } from '../../../shared/contracts/connect/connect.pairing'
export function probeGrant(store:ConnectStore,pairing:ConnectPairing,peerId:string,requestId:string):ConnectReply {
  return {version:1,state:store.get(peerId)?.requestId===requestId?'trusted':pairing.getIncoming(peerId)?.requestId===requestId?'pending':'denied'}
}
