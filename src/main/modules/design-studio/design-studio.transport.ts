import { registerProtectedIpcHandler } from '../../security/ipc-guard'
import { enterWork,leaveWork } from '../../platform/lifecycle/maintenance.gate'
import { STUDIO_BINARY_CHANNEL,isStudioBinary } from '../../../shared/contracts/design-studio/design-studio'
import { printingContext } from '../printing/printing.security'
import { authorizeStudio } from './design-studio.access'
import { readStudioAsset,clearStudioAssets } from './design-studio.assets'
import { readStudioPreview,clearStudioPreviews } from './design-studio.preview'
const active=new Set<number>()
export function clearStudioStorage(senderId?:number){clearStudioAssets(senderId);clearStudioPreviews(senderId)}
export function registerDesignStudioTransport(){
  registerProtectedIpcHandler(STUDIO_BINARY_CHANNEL,async(event,...args)=>{
    const senderId=event.sender.id
    if(args.length!==1||!isStudioBinary(args[0])||active.has(senderId))throw new Error('INVALID_STUDIO_TRANSFER')
    if(!enterWork())throw new Error('BUSY')
    active.add(senderId)
    try{
      const q=args[0],ctx=await printingContext(senderId),actor=await authorizeStudio(ctx,q)
      return q.kind==='pdf'?await readStudioPreview(ctx,actor,q,q.handle):readStudioAsset(ctx,actor,q,q.handle,q.assetId!)
    }finally{active.delete(senderId);leaveWork()}
  })
}
