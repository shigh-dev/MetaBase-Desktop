// src/connect-hub/admin.ts
import { resolve } from 'node:path'
import { rm,writeFile,rename,lstat } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { initializeHubConfig } from './bootstrap'
import { loadHubConfig } from './config'
import { hubIdentityAddress,hubDevices,changeHubDevice } from './admin-service'
import { isConnectPeerId } from '../shared/contracts/connect/connect.protocol'
import { parseHubAddress,isPublicHubAddress } from '../shared/contracts/connect/connect.network'
async function main():Promise<void>{
 const [configArg,command,peer,confirm]=process.argv.slice(2)
 if(!configArg||!command)throw new Error('Usage: tsx src/connect-hub/admin.ts <config> init <publicIPv4> | list | approve|revoke <peerId> --verified | provision')
 if(command==='init'){if(!peer||confirm)throw new Error('HUB_ADMIN_INVALID');await initializeHubConfig(resolve(configArg),peer);console.log('Private Hub configuration created.');return}
 const config=await loadHubConfig(resolve(configArg))
 if(command==='provision'){
  if(peer||confirm)throw new Error('HUB_ADMIN_INVALID')
  if(!isPublicHubAddress(config.publicAddress))throw new Error('HUB_PUBLIC_IPV4_REQUIRED')
  const hub=parseHubAddress(await hubIdentityAddress(resolve(configArg)))
  const dest=resolve('src/main/modules/connect/connect.hub-defaults.ts'),temp=`${dest}.${randomUUID()}.tmp`
  const stat=await lstat(dest);if(!stat.isFile()||stat.isSymbolicLink())throw new Error('HUB_PROVISION_TARGET_INVALID')
  try{await writeFile(temp,`// src/main/modules/connect/connect.hub-defaults.ts\n// Public deployment setting only. Never embed secrets.\nexport const DEFAULT_CONNECT_HUB:string|null=${JSON.stringify(hub.address)}\n`,{flag:'wx',flush:true});await rename(temp,dest)}finally{await rm(temp,{force:true}).catch(()=>undefined)}
  console.log(`Pinned public Hub: ${hub.address}. Rebuild installer from this source.`);return
 }
 if(!config.enrollment)throw new Error('HUB_ENROLLMENT_DISABLED')
 if(command==='list'){
  const devices=await hubDevices(resolve(configArg));console.log('Approved:',devices.approved.length)
  for(const item of devices.pending)console.log(`${item.deviceId}  ${item.peerId}  ${new Date(item.requestedAt).toISOString()}`)
  return
 }
 if(!isConnectPeerId(peer)||confirm!=='--verified'||(command!=='approve'&&command!=='revoke'))throw new Error('Verify the full device identity independently; use approve|revoke <full PeerID> --verified')
 await changeHubDevice(resolve(configArg),peer,command,true);console.log(command==='approve'?'Device approved.':'Device removed from Hub authorization.')
}
void main().catch(error=>{console.error(error instanceof Error?error.message:'HUB_ADMIN_FAILED');process.exitCode=1})
