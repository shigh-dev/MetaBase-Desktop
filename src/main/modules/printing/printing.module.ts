import { defineBackendModule } from '../../platform/modules/registry'
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import { PRINTING_METHODS as M,PRINTING_POLICY as policy,isPrintPreviewRequest,isPrintArtifactRequest,isPrintSubmitRequest,isPrintEmpty } from '../../../shared/contracts/printing/printing'
import { printingService as s } from './printing.service'
export default defineBackendModule({id:'printing',operations:[
  defineRpcOperation({method:M.PREVIEW,access:'session',policy,validate:isPrintPreviewRequest,handle:s.preview}),
  defineRpcOperation({method:M.RELEASE,access:'session',policy,validate:isPrintArtifactRequest,handle:(ctx,q)=>s.release(ctx,q.artifactId)}),
  defineRpcOperation({method:M.PRINTERS,access:'session',policy,validate:isPrintEmpty,handle:ctx=>s.printers(ctx)}),
  defineRpcOperation({method:M.SUBMIT,access:'session',policy,validate:isPrintSubmitRequest,handle:s.submit}),
  defineRpcOperation({method:M.EXPORT,access:'session',policy,validate:isPrintArtifactRequest,handle:(ctx,q)=>s.export(ctx,q.artifactId)})
]})
