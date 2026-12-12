import { registerProtectedIpcHandler } from '../../security/ipc-guard'
import { isPrintArtifactRequest, PRINTING_BINARY_CHANNEL } from '../../../shared/contracts/printing/printing'
import { accessPrintArtifact, clearPrintArtifacts } from './printing.artifacts.service'
import { printingContext } from './printing.security'
const active=new Set<number>()
export function registerPrintingTransport():void{
  registerProtectedIpcHandler(PRINTING_BINARY_CHANNEL,async(event,...args)=>{
    const id=event.sender.id
    if(args.length!==1||!isPrintArtifactRequest(args[0])||active.has(id))throw new Error('INVALID_PRINT_TRANSFER')
    active.add(id)
    try{const a=await accessPrintArtifact(await printingContext(id),args[0].artifactId);return Uint8Array.from(a.bytes)}finally{active.delete(id)}
  })
}
export {clearPrintArtifacts}
