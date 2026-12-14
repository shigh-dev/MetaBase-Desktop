// src/main/modules/connect/connect.grants.ts
import type { ConnectStore } from './connect.store'
import type { ConnectPairing } from './connect.pairing'
import type { ConnectReply } from '../../../shared/contracts/connect/connect.pairing'
export function probeGrant(store:ConnectStore,pairing:ConnectPairing,peerId:string):ConnectReply {
  return {version:1,state:store.get(peerId)?.role?'trusted':pairing.getIncoming(peerId)?'pending':'denied'}
}
