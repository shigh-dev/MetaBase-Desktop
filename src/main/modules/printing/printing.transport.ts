// src/main/modules/printing/printing.transport.ts
import { registerProtectedIpcHandler } from '../../security/ipc-guard'
import { isPrintArtifactRequest, PRINTING_BINARY_CHANNEL } from '../../../shared/contracts/printing/printing'
import { accessPrintArtifact, clearPrintArtifacts } from './printing.artifacts.service'
import { printingContext } from './printing.security'
import {enterWork,leaveWork} from '../../platform/lifecycle/maintenance.gate'
const active=new Set<number>()
export function registerPrintingTransport():void{
  registerProtectedIpcHandler(PRINTING_BINARY_CHANNEL,async(event,...args)=>{
    const id=event.sender.id
    if(args.length!==1||!isPrintArtifactRequest(args[0])||active.has(id))throw new Error('INVALID_PRINT_TRANSFER')
    if(!enterWork())throw Error('BUSY')
    active.add(id)
    try{const a=await accessPrintArtifact(await printingContext(id),args[0].artifactId);return Uint8Array.from(a.bytes)}finally{leaveWork();active.delete(id)}
  })
}
export {clearPrintArtifacts}
