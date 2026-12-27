import { defineBackendModule } from '../../platform/modules/registry'
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import { STUDIO_METHODS as M,STUDIO_PERMISSIONS as P,isStudioList,isStudioScope,isStudioRevision,isStudioSave,isStudioPreview,type StudioScope } from '../../../shared/contracts/design-studio/design-studio'
import { studioExact,studioId } from '../../../shared/contracts/design-studio/design-validation'
import type { StudioMutationRequest } from './design-studio.repository'
import { designStudioService as s } from './design-studio.service'
const policy=P.ACCESS
function isMutation(v:unknown):v is StudioMutationRequest{
  if(!studioExact(v,['legalEntityId','branchId','id','revision','expectedVersion']))return false
  const {expectedVersion,...revision}=v
  return isStudioRevision(revision)&&typeof expectedVersion==='number'&&Number.isSafeInteger(expectedVersion)&&expectedVersion>=1&&expectedVersion<=1_000_000_000
}
function isRelease(v:unknown):v is StudioScope&{handle:string}{
  return studioExact(v,['legalEntityId','branchId','handle'])&&isStudioScope({legalEntityId:v.legalEntityId,branchId:v.branchId})&&studioId(v.handle)
}
export default defineBackendModule({id:'design-studio',operations:[
  defineRpcOperation({method:M.CATALOG,access:'session',policy,validate:isStudioScope,handle:s.catalog}),
  defineRpcOperation({method:M.LIST,access:'session',policy,validate:isStudioList,handle:s.list}),
  defineRpcOperation({method:M.GET,access:'session',policy,validate:isStudioRevision,handle:s.get}),
  defineRpcOperation({method:M.SAVE,access:'session',policy,validate:isStudioSave,handle:s.save}),
  defineRpcOperation({method:M.DUPLICATE,access:'session',policy,validate:isMutation,handle:s.duplicate}),
  defineRpcOperation({method:M.PUBLISH,access:'session',policy,validate:isMutation,handle:s.publish}),
  defineRpcOperation({method:M.ARCHIVE,access:'session',policy,validate:isMutation,handle:s.archive}),
  defineRpcOperation({method:M.DEFAULT,access:'session',policy,validate:isMutation,handle:s.makeDefault}),
  defineRpcOperation({method:M.IMPORT,access:'session',policy,validate:isStudioList,handle:s.import}),
  defineRpcOperation({method:M.EXPORT,access:'session',policy,validate:isStudioRevision,handle:s.export}),
  defineRpcOperation({method:M.ASSET_PICK,access:'session',policy,validate:isStudioScope,handle:s.assetPick}),
  defineRpcOperation({method:M.PREVIEW,access:'session',policy,validate:isStudioPreview,handle:s.preview}),
  defineRpcOperation({method:M.RELEASE,access:'session',policy,validate:isRelease,handle:s.release})
]})
