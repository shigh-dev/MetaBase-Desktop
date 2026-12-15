// src/main/modules/connect/connect.provisioning.ts
import { parseHubAddress,type ConnectHubAddress } from '../../../shared/contracts/connect/connect.network'
import { DEFAULT_CONNECT_HUB } from './connect.hub-defaults'
export function defaultConnectHub(value:string|null=DEFAULT_CONNECT_HUB):{hub?:ConnectHubAddress;invalid:boolean}{
 if(value===null)return {invalid:false}
 try{return {hub:parseHubAddress(value),invalid:false}}catch{return {invalid:true}}
}
