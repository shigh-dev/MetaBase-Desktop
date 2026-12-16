// src/main/modules/connect/cloud/session.ts
import { performance } from 'node:perf_hooks'
import type { ConnectReadChannel } from '../connect.transport'
import type { CloudDirectoryRecord } from '../../../../shared/contracts/connect/connect.cloud'
import type { CloudDirectory } from './directory'
import type { CloudMailbox } from './mailbox'
export function openCloudRead(peer:CloudDirectoryRecord,directory:CloudDirectory,mailbox:CloudMailbox,lifetime:AbortSignal):ConnectReadChannel{
 const aborter=new AbortController(),signal=AbortSignal.any([lifetime,aborter.signal])
 let pending=false,closed=false,current=peer,checked=performance.now()
 return {
  async request(request){
   if(closed||pending||signal.aborted)throw new Error('CONNECT_CLOUD_SESSION')
   pending=true
   try{
    // A process restart invalidates the remote snapshot; never replay it against a new epoch.
    if(performance.now()-checked>=15_000){
     const latest=await directory.resolve(peer.peerId,signal)
     if(latest.epoch!==peer.epoch||latest.uid!==peer.uid||latest.key!==peer.key)throw new Error('CONNECT_CLOUD_SESSION')
     current=latest;checked=performance.now()
    }
    return await mailbox.call(current,request,signal)
   }finally{pending=false}
  },
  close(){closed=true;aborter.abort()}
 }
}
