import { randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { requireReportingActiveScope } from '../reporting/reporting.scope'
import type { StudioActor } from './design-studio.access'
import type { StudioScope,StudioListRequest,StudioRevisionRequest,StudioTemplateSummary,StudioSaveRequest } from '../../../shared/contracts/design-studio/design-studio'
import type { StudioProject } from '../../../shared/contracts/design-studio/design-document'
import { studioPageSize } from '../../../shared/contracts/design-studio/design-document'
import { isStudioProject } from '../../../shared/contracts/design-studio/design-validation'
import { isPrintSettings } from '../../../shared/contracts/printing/printing-template'
import { STUDIO_RENDERER_VERSION,studioProjectHash,studioPaperDb,verifyStudioProjectImages } from './design-studio.template'
export type StudioMutationRequest=StudioRevisionRequest & {expectedVersion:number}
const statuses=['DRAFT','ACTIVE','SUPERSEDED','ARCHIVED'] as const
const summarySelect={id:true,revision:true,templateFamilyKey:true,name:true,documentType:true,status:true,isDefault:true,version:true,renderingSettings:true,updatedAt:true} as const
const fullSelect={...summarySelect,layoutSchema:true,contentHash:true,locale:true,paperType:true,templateKey:true,scopeKey:true,allowExport:true,allowReprint:true} as const
type SummaryRow=Prisma.DocumentTemplateGetPayload<{select:typeof summarySelect}>
type FullRow=Prisma.DocumentTemplateGetPayload<{select:typeof fullSelect}>
const scoped=(a:StudioActor,s:StudioScope)=>({tenantId:a.tenantId,legalEntityId:s.legalEntityId,branchId:s.branchId,scope:'BRANCH' as const,rendererVersion:STUDIO_RENDERER_VERSION,engine:'STRUCTURED_LAYOUT' as const,renderFormat:'PDF' as const,isSystemProtected:false,allowOfflineRendering:true,requiresApproval:false})
const identity=(a:StudioActor,s:StudioRevisionRequest)=>({...scoped(a,s),id:s.id,revision:s.revision})
function toSummary(row:SummaryRow):StudioTemplateSummary{
  const status=statuses.find(x=>x===row.status)
  if(!status||!isPrintSettings(row.renderingSettings))throw new RpcFault('CONFLICT')
  return {id:row.id,revision:row.revision,familyKey:row.templateFamilyKey,name:row.name,documentType:row.documentType,status,isDefault:row.isDefault,version:row.version,settings:row.renderingSettings,updatedAt:row.updatedAt.toISOString()}
}
function toProject(row:FullRow):StudioProject{
  const p=row.layoutSchema,s=toSummary(row)
  if(!isStudioProject(p)||row.contentHash!==studioProjectHash(p))throw new RpcFault('CONFLICT')
  if(!Object.keys(p.layout.settings).every(k=>p.layout.settings[k as keyof typeof p.layout.settings]===s.settings[k as keyof typeof s.settings]))throw new RpcFault('CONFLICT')
  if(row.locale!==p.layout.settings.locale||row.paperType!==studioPaperDb(p.layout.settings.paper))throw new RpcFault('CONFLICT')
  verifyStudioProjectImages(p)
  return p
}
const asJson=(v:unknown):Prisma.InputJsonValue=>JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue
function fields(project:StudioProject){
  const s=project.layout.settings,p=studioPageSize(s),m=project.layout.margins
  return {locale:s.locale,textDirection:s.direction==='rtl'?'RTL' as const:'LTR' as const,paperType:studioPaperDb(s.paper),
    paperWidthMm:Math.round(p.width),paperHeightMm:Math.round(p.height),marginTopMm:Math.round(m.top),marginRightMm:Math.round(m.right),marginBottomMm:Math.round(m.bottom),marginLeftMm:Math.round(m.left),
    layoutSchema:asJson(project),renderingSettings:asJson(s),layoutSchemaVersion:1,contentHash:studioProjectHash(project)}
}
async function transaction<T>(a:StudioActor,s:StudioScope,fn:(tx:Prisma.TransactionClient)=>Promise<T>):Promise<T>{
  const db=await connectDatabase()
  try{return await db.$transaction(async (tx:Prisma.TransactionClient)=>{await requireReportingActiveScope(tx,a,s);return fn(tx)},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}
  catch(error){if(error instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2003','P2025','P2034'].includes(error.code))throw new RpcFault('CONFLICT');throw error}
}
async function full(tx:Prisma.TransactionClient,a:StudioActor,s:StudioRevisionRequest):Promise<FullRow>{
  const row=await tx.documentTemplate.findFirst({where:identity(a,s),select:fullSelect})
  if(!row)throw new RpcFault('ACCESS_DENIED')
  return row
}
function expectVersion(row:FullRow,version:number){if(row.version!==version||row.version>=1_000_000_000)throw new RpcFault('CONFLICT')}
async function changed(tx:Prisma.TransactionClient,a:StudioActor,s:StudioRevisionRequest,version:number,data:Prisma.DocumentTemplateUpdateManyMutationInput){
  const result=await tx.documentTemplate.updateMany({where:{...identity(a,s),version},data:{...data,updatedById:a.userId,version:{increment:1}}})
  if(result.count!==1)throw new RpcFault('CONFLICT')
}
async function createDraft(tx:Prisma.TransactionClient,a:StudioActor,s:StudioListRequest,name:string,project:StudioProject,previous?:FullRow){
  const family=previous?.templateFamilyKey??('studio-'+randomUUID())
  let revision=1
  const scopeKey='BRANCH:'+s.branchId
  const current=await tx.documentTemplate.count({where:{...scoped(a,s),documentType:s.documentType,status:{in:['DRAFT','ACTIVE']}}})
  if(current>=100)throw new RpcFault('BUSY')
  if(previous){
    const [draft,latest]=await Promise.all([
      tx.documentTemplate.findFirst({where:{...scoped(a,s),templateFamilyKey:family,status:'DRAFT'},select:{id:true}}),
      tx.documentTemplate.findFirst({where:{...scoped(a,s),templateFamilyKey:family},orderBy:{revision:'desc'},select:{revision:true}})
    ])
    if(draft||!latest||latest.revision>=1_000_000_000)throw new RpcFault('CONFLICT')
    revision=latest.revision+1
  }
  const row=await tx.documentTemplate.create({data:{...scoped(a,s),scopeKey,templateFamilyKey:family,templateKey:family,code:family,revision,name,documentType:s.documentType,status:'DRAFT',
    supersedesTemplateId:previous?.id??null,isDefault:false,allowExport:true,allowReprint:true,createdById:a.userId,updatedById:a.userId,originDeviceId:a.deviceId,...fields(project)},select:fullSelect})
  return {summary:toSummary(row),project}
}
export const studioRepository={
  list(a:StudioActor,s:StudioListRequest){
    return transaction(a,s,async tx=>{
      const where={...scoped(a,s),documentType:s.documentType}
      const [current,history]=await Promise.all([
        tx.documentTemplate.findMany({where:{...where,status:{in:['DRAFT','ACTIVE']}},select:summarySelect,orderBy:[{updatedAt:'desc'},{id:'asc'}],take:101}),
        tx.documentTemplate.findMany({where:{...where,status:{in:['SUPERSEDED','ARCHIVED']}},select:summarySelect,orderBy:[{updatedAt:'desc'},{id:'asc'}],take:50})
      ])
      if(current.length>100)throw new RpcFault('CONFLICT')
      return [...current,...history].map(toSummary)
    })
  },
  get(a:StudioActor,s:StudioRevisionRequest){
    return transaction(a,s,async tx=>{const row=await full(tx,a,s);return {summary:toSummary(row),project:toProject(row)}})
  },
  save(a:StudioActor,s:StudioSaveRequest,project:StudioProject){
    verifyStudioProjectImages(project)
    return transaction(a,s,async tx=>{
      if(!s.previous)return createDraft(tx,a,s,s.name,project)
      const row=await full(tx,a,s.previous)
      expectVersion(row,s.expectedVersion!)
      if(row.documentType!==s.documentType)throw new RpcFault('CONFLICT')
      if(row.status==='ACTIVE')return createDraft(tx,a,s,s.name,project,row)
      if(row.status!=='DRAFT')throw new RpcFault('CONFLICT')
      await changed(tx,a,s.previous,row.version,{name:s.name,...fields(project)})
      const next=await full(tx,a,s.previous);return {summary:toSummary(next),project}
    })
  },
  import(a:StudioActor,s:StudioListRequest,name:string,project:StudioProject){
    verifyStudioProjectImages(project)
    return transaction(a,s,tx=>createDraft(tx,a,s,name,project))
  },
  duplicate(a:StudioActor,s:StudioMutationRequest){
    return transaction(a,s,async tx=>{
      const row=await full(tx,a,s);expectVersion(row,s.expectedVersion)
      return createDraft(tx,a,{...s,documentType:row.documentType},row.name,toProject(row))
    })
  },
  publish(a:StudioActor,s:StudioMutationRequest){
    return transaction(a,s,async tx=>{
      const row=await full(tx,a,s);expectVersion(row,s.expectedVersion)
      if(row.status!=='DRAFT')throw new RpcFault('CONFLICT')
      const project=toProject(row),now=new Date()
      const previous:FullRow[]=await tx.documentTemplate.findMany({where:{...scoped(a,s),documentType:row.documentType,templateFamilyKey:row.templateFamilyKey,status:'ACTIVE'},select:fullSelect,take:2})
      if(previous.length>1||previous.some(x=>x.revision>=row.revision||x.version>=1_000_000_000))throw new RpcFault('CONFLICT')
      const old=previous[0]
      const keepDefault=!!old?.isDefault&&old.locale===row.locale&&old.paperType===row.paperType&&toProject(old).layout.settings.orientation===project.layout.settings.orientation
      if(old)await changed(tx,a,{...s,id:old.id,revision:old.revision},old.version,{status:'SUPERSEDED',isDefault:false,supersededAt:now,effectiveUntil:now})
      if(keepDefault)await tx.documentTemplate.updateMany({where:{...scoped(a,s),documentType:row.documentType,locale:row.locale,paperType:row.paperType,status:'ACTIVE',isDefault:true,id:{not:row.id}},data:{isDefault:false,updatedById:a.userId,version:{increment:1}}})
      await changed(tx,a,s,row.version,{status:'ACTIVE',isDefault:keepDefault,activatedAt:now,activatedById:a.userId,effectiveFrom:now,effectiveUntil:null})
      return toSummary(await full(tx,a,s))
    })
  },
  makeDefault(a:StudioActor,s:StudioMutationRequest){
    return transaction(a,s,async tx=>{
      const row=await full(tx,a,s);expectVersion(row,s.expectedVersion)
      if(row.status!=='ACTIVE')throw new RpcFault('CONFLICT')
      toProject(row)
      await tx.documentTemplate.updateMany({where:{...scoped(a,s),documentType:row.documentType,locale:row.locale,paperType:row.paperType,status:'ACTIVE',isDefault:true,id:{not:row.id}},data:{isDefault:false,updatedById:a.userId,version:{increment:1}}})
      if(!row.isDefault)await changed(tx,a,s,row.version,{isDefault:true})
      return toSummary(await full(tx,a,s))
    })
  },
  archive(a:StudioActor,s:StudioMutationRequest){
    return transaction(a,s,async tx=>{
      const row=await full(tx,a,s);expectVersion(row,s.expectedVersion)
      if(row.status==='ARCHIVED')return toSummary(row)
      if(row.status!=='DRAFT'&&row.status!=='ACTIVE'&&row.status!=='SUPERSEDED')throw new RpcFault('CONFLICT')
      const now=new Date()
      await changed(tx,a,s,row.version,{status:'ARCHIVED',isDefault:false,archivedAt:now,effectiveUntil:now})
      return toSummary(await full(tx,a,s))
    })
  }
}
