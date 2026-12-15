// src/main/modules/connect/connect.hub-host.ts
import { join } from 'node:path'
import type { ConnectNetworkConfig } from './connect.network-config'
import type { HubService } from '../../../connect-hub/service'
import { loadHubConfig } from '../../../connect-hub/config'
import { hubIdentityAddress } from '../../../connect-hub/admin-service'
export const hostConfigPath=(root:string)=>join(root,'hub','config.json')
export async function startHostedHub(root:string,config:ConnectNetworkConfig):Promise<HubService|undefined>{
 if(config.hostPort===undefined)return undefined
 const path=hostConfigPath(root),saved=await loadHubConfig(path)
 if(!config.hub||saved.listenPort!==config.hostPort||await hubIdentityAddress(path)!==config.hub.address)throw new Error('CONNECT_HUB_CONFIG_INVALID')
 const {startHubService}=await import('../../../connect-hub/service')
 const service=await startHubService(path)
 if(service.address!==config.hub.address){await service.stop();throw new Error('CONNECT_HUB_CONFIG_INVALID')}
 return service
}
