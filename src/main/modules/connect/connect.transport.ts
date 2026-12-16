// src/main/modules/connect/connect.transport.ts
import type { ConnectEndpoint } from '../../../shared/contracts/connect/connect.transport'
import type { ConnectReply,ConnectRequest } from '../../../shared/contracts/connect/connect.pairing'
import type { ConnectReadRequest } from '../../../shared/contracts/connect/connect.read'
import type { ConnectNetworkView } from '../../../shared/contracts/connect/connect.network'
export type ConnectHandler=(peerId:string,request:ConnectRequest)=>Promise<ConnectReply>
export interface ConnectReadChannel {
 request(request:ConnectReadRequest):Promise<ConnectReply>
 close():void
}
export interface ConnectTransport {
 openRead(endpoint:ConnectEndpoint):Promise<ConnectReadChannel>
 network():ConnectNetworkView
 endpoint():ConnectEndpoint
 find(id:string):Promise<ConnectEndpoint>
 request(endpoint:ConnectEndpoint,request:ConnectRequest):Promise<ConnectReply>
 disconnect(peerId:string):Promise<void>
 stop():Promise<void>
}
