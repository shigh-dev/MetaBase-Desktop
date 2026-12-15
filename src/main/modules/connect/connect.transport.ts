// src/main/modules/connect/connect.transport.ts
import type { ConnectEndpoint } from '../../../shared/contracts/connect/connect.transport'
import type { ConnectReply, ConnectRequest } from '../../../shared/contracts/connect/connect.pairing'
export type ConnectHandler = (peerId: string, request: ConnectRequest)=>Promise<ConnectReply>
export interface ConnectReadChannel {
  request(request: import('../../../shared/contracts/connect/connect.read').ConnectReadRequest):Promise<ConnectReply>
  close():void
}
export interface ConnectTransport {
  openRead(endpoint:ConnectEndpoint):Promise<ConnectReadChannel>
  network?(): import('../../../shared/contracts/connect/connect.network').ConnectNetworkView
  endpoint(): ConnectEndpoint
  find(id:string):Promise<ConnectEndpoint>
  request(endpoint: ConnectEndpoint, request: ConnectRequest): Promise<ConnectReply>
  disconnect(peerId: string): Promise<void>
  stop(): Promise<void>
}
