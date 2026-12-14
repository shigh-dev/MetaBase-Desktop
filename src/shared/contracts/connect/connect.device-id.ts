// src/shared/contracts/connect/connect.device-id.ts
export function isConnectDeviceId(value:unknown):value is string {return typeof value==='string'&&/^[0-9]{12}$/.test(value)}
export function formatConnectDeviceId(value:string):string {return isConnectDeviceId(value)?value.replace(/(\d{3})(?=\d)/g,'$1 '):'—'}
export type ConnectRelationshipRole='owner'|'branch'
export const isConnectRelationshipRole=(v:unknown):v is ConnectRelationshipRole=>v==='owner'||v==='branch'
export const isConnectRequestId=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v)
