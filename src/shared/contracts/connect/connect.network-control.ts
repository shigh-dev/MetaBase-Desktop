// src/shared/contracts/connect/connect.network-control.ts
import { connectRecord,exactKeys,isConnectPeerId } from './connect.protocol'
import { isHubPort,isPublicHubAddress,parseHubAddress } from './connect.network'
import { isConnectDeviceId } from './connect.device-id'
export const CONNECT_NETWORK_METHODS={STATUS:'connect.network.status',CONFIGURE:'connect.network.configure',DEVICES:'connect.network.devices',DECIDE:'connect.network.decide',COPY:'connect.network.copy'} as const
export type NetworkMode='lan'|'client'|'host'|'invalid'
export interface NetworkAdminView {mode:NetworkMode;hubAddress:string|null;hostRunning:boolean;hostPort:number|null;localPeerId:string|null;hostError:boolean}
export type NetworkSetup={mode:'lan';password:string}|{mode:'client';hubAddress:string;password:string}|{mode:'host';publicAddress:string;listenPort:number;password:string}
const password=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=1024
const pinned=(v:unknown):v is string=>{try{return parseHubAddress(v).address===v}catch{return false}}
export function isNetworkSetup(v:unknown):v is NetworkSetup{
 if(!connectRecord(v)||!password(v.password))return false
 if(v.mode==='lan')return exactKeys(v,['mode','password'])
 if(v.mode==='client')return exactKeys(v,['mode','hubAddress','password'])&&pinned(v.hubAddress)
 return v.mode==='host'&&exactKeys(v,['mode','publicAddress','listenPort','password'])&&isPublicHubAddress(v.publicAddress)&&isHubPort(v.listenPort)
}
export function isNetworkAdminView(v:unknown):v is NetworkAdminView{return connectRecord(v)&&['lan','client','host','invalid'].includes(String(v.mode))&&(v.hubAddress===null||pinned(v.hubAddress))&&typeof v.hostRunning==='boolean'&&typeof v.hostError==='boolean'&&(v.hostPort===null||isHubPort(v.hostPort))&&(v.localPeerId===null||isConnectPeerId(v.localPeerId))}
export interface HubListQuery {offset:number}
export interface HubDevice {peerId:string;deviceId:string;state:'pending'|'approved';fixed:boolean}
export interface HubDevicesView {items:HubDevice[];total:number;offset:number}
export function isHubListQuery(v:unknown):v is HubListQuery{return connectRecord(v)&&exactKeys(v,['offset'])&&typeof v.offset==='number'&&Number.isSafeInteger(v.offset)&&v.offset>=0&&v.offset<=2304}
export function isHubDevicesView(v:unknown):v is HubDevicesView{return connectRecord(v)&&typeof v.total==='number'&&Number.isSafeInteger(v.total)&&v.total>=0&&v.total<=2304&&typeof v.offset==='number'&&Number.isSafeInteger(v.offset)&&v.offset>=0&&Array.isArray(v.items)&&v.items.length<=25&&v.items.every(x=>connectRecord(x)&&isConnectPeerId(x.peerId)&&isConnectDeviceId(x.deviceId)&&(x.state==='pending'||x.state==='approved')&&typeof x.fixed==='boolean')}
export interface HubDecision {peerId:string;decision:'approve'|'revoke';verified:true;password:string}
export function isHubDecision(v:unknown):v is HubDecision{return connectRecord(v)&&exactKeys(v,['peerId','decision','verified','password'])&&isConnectPeerId(v.peerId)&&(v.decision==='approve'||v.decision==='revoke')&&v.verified===true&&password(v.password)}
export interface NetworkCopy {value:'hub'|'identity'}
export function isNetworkCopy(v:unknown):v is NetworkCopy{return connectRecord(v)&&exactKeys(v,['value'])&&(v.value==='hub'||v.value==='identity')}
