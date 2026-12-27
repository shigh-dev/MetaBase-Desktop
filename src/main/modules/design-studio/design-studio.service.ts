import { RpcFault,type RpcContext } from '../../platform/ipc/rpc-router'
import type { StudioScope,StudioListRequest,StudioRevisionRequest,StudioSaveRequest,StudioTemplateSummary,StudioTemplateDetail } from '../../../shared/contracts/design-studio/design-studio'
import type { StudioProject } from '../../../shared/contracts/design-studio/design-document'
import { authorizeStudio,type StudioActor } from './design-studio.access'
import { studioRepository,type StudioMutationRequest } from './design-studio.repository'
import { assetMeta,assembleStudioProject,cacheStudioAssets,pickStudioAsset,releaseStudioAsset } from './design-studio.assets'
import { studioCatalog } from './design-studio.catalog'
import { resolvePrintBranding } from '../printing/printing.branding.service'
import { createStudioPreview,releaseStudioPreview } from './design-studio.preview'
import { importStudioTemplate,exportStudioTemplate } from './design-studio.transfer'
type RecordWithProject={summary:StudioTemplateSummary;project:StudioProject}
function detail(ctx:RpcContext,a:StudioActor,s:StudioScope,r:RecordWithProject,handle?:string):StudioTemplateDetail{
  return {...r.summary,layout:r.project.layout,assets:r.project.assets.map(assetMeta),assetHandle:handle??cacheStudioAssets(ctx,a,s,r.project.assets)}
}
export const designStudioService={
  async catalog(ctx:RpcContext,s:StudioScope){
    const actor=await authorizeStudio(ctx,s)
    const {logoDataUrl}=await resolvePrintBranding(ctx,s)
    const current=await authorizeStudio(ctx,s)
    if(current.sessionId!==actor.sessionId||current.userId!==actor.userId||current.tenantId!==actor.tenantId||current.deviceId!==actor.deviceId||current.membershipId!==actor.membershipId)throw new RpcFault('ACCESS_DENIED')
    return {...studioCatalog(),...(logoDataUrl?{logoDataUrl}:{})}
  },
  async list(ctx:RpcContext,s:StudioListRequest){return studioRepository.list(await authorizeStudio(ctx,s),s)},
  async get(ctx:RpcContext,s:StudioRevisionRequest){const a=await authorizeStudio(ctx,s);return detail(ctx,a,s,await studioRepository.get(a,s))},
  async save(ctx:RpcContext,s:StudioSaveRequest){
    const a=await authorizeStudio(ctx,s),p=assembleStudioProject(ctx,a,s,s.layout,s.assetHandles)
    const handle=cacheStudioAssets(ctx,a,s,p.assets)
    try{return detail(ctx,a,s,await studioRepository.save(a,s,p),handle)}catch(error){releaseStudioAsset(ctx,a,s,handle);throw error}
  },
  async duplicate(ctx:RpcContext,s:StudioMutationRequest){
    const a=await authorizeStudio(ctx,s),previous=await studioRepository.get(a,s),handle=cacheStudioAssets(ctx,a,s,previous.project.assets)
    try{return detail(ctx,a,s,await studioRepository.duplicate(a,s),handle)}catch(error){releaseStudioAsset(ctx,a,s,handle);throw error}
  },
  async publish(ctx:RpcContext,s:StudioMutationRequest){return studioRepository.publish(await authorizeStudio(ctx,s),s)},
  async archive(ctx:RpcContext,s:StudioMutationRequest){return studioRepository.archive(await authorizeStudio(ctx,s),s)},
  async makeDefault(ctx:RpcContext,s:StudioMutationRequest){return studioRepository.makeDefault(await authorizeStudio(ctx,s),s)},
  async import(ctx:RpcContext,s:StudioListRequest){const r=await importStudioTemplate(ctx,s);return r?detail(ctx,r.actor,s,r.record,r.handle):null},
  export:exportStudioTemplate,assetPick:pickStudioAsset,preview:createStudioPreview,
  async release(ctx:RpcContext,s:StudioScope&{handle:string}){
    const a=await authorizeStudio(ctx,s)
    return {released:releaseStudioAsset(ctx,a,s,s.handle)||releaseStudioPreview(ctx,a,s,s.handle)}
  }
}
