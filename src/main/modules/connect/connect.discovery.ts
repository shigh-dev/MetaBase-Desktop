// src/main/modules/connect/connect.discovery.ts
import type { ConnectEndpoint } from '../../../shared/contracts/connect/connect.transport'
import { isConnectPeerId } from '../../../shared/contracts/connect/connect.protocol'
// Preserve the cryptographic peer identity while discarding all legacy route hints.
// Old addresses may exist in protected R08–R14 records; they can never be dialled by R15.
export function normalizeEndpoint(endpoint:ConnectEndpoint):ConnectEndpoint{
 if(!isConnectPeerId(endpoint.peerId)||!Array.isArray(endpoint.addresses)||endpoint.addresses.length>16||!endpoint.addresses.every(a=>typeof a==='string'&&a.length<=256))throw new Error('CONNECT_ENDPOINT_INVALID')
 return {peerId:endpoint.peerId,addresses:[]}
}
