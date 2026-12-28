import { useEffect,useMemo,useSyncExternalStore } from 'react'
import type { StudioScope,StudioTemplateSummary,StudioTemplateDetail } from '../../../../shared/contracts/design-studio/design-studio'
import type { StudioLayout,StudioAssetMeta } from '../../../../shared/contracts/design-studio/design-document'
import { STUDIO_LIMITS } from '../../../../shared/contracts/design-studio/design-document'
import { isStudioLayout,studioReferencedAssets } from '../../../../shared/contracts/design-studio/design-validation'
import { defaultStudioLayout } from '../../../../shared/contracts/design-studio/design-defaults'
import { studioSource } from '../../../../shared/contracts/design-studio/design-catalog'
import type { PrintLocale } from '../../../../shared/contracts/printing/printing-template'
import type { PrintSource } from '../../../../shared/contracts/printing/printing'
import { studioApi,type StudioCatalogResult,type StudioMutationRequest } from './design-studio.api'
export interface StudioAssetView extends StudioAssetMeta {handle:string;url:string}
export interface StudioEditorState {
 catalog:StudioCatalogResult|null;templates:readonly StudioTemplateSummary[];current:StudioTemplateSummary|null;name:string;layout:StudioLayout;
 assets:readonly StudioAssetView[];dirty:boolean;busy:boolean;loading:boolean;error:string|null;previewBytes:Uint8Array|null
}
const code=(e:unknown)=>e instanceof Error&&/^[A-Z0-9_]{1,100}$/.test(e.message)?e.message:'UNAVAILABLE'
export function createStudioEditorStore(scope:StudioScope,documentType:string,locale:PrintLocale){
 const listRequest={...scope,documentType},fresh=()=>defaultStudioLayout(locale,studioSource(documentType)?.paper??'A4')
 const initial=():StudioEditorState=>({catalog:null,templates:[],current:null,name:'',layout:fresh(),assets:[],dirty:false,busy:false,loading:true,error:null,previewBytes:null})
 let state=initial(),generation=0,started=false,locked=false,groupHandle:string|null=null,previewHandle:string|null=null
 const listeners=new Set<()=>void>()
 const patch=(v:Partial<StudioEditorState>)=>{state={...state,...v};for(const f of listeners)f()}
 const release=(handle:string)=>void studioApi.release(scope,handle).catch(()=>undefined)
 const cleanup=(assets:readonly StudioAssetView[],group:string|null,preview:string|null)=>{
   const handles=new Set(assets.map(x=>x.handle));if(group)handles.add(group);if(preview)handles.add(preview)
   handles.forEach(release)
 }
 const clearPreview=()=>{if(previewHandle)release(previewHandle);previewHandle=null;if(state.previewBytes)patch({previewBytes:null})}
 const alive=(g:number)=>started&&generation===g
 const revision=(r:StudioTemplateSummary)=>({...scope,id:r.id,revision:r.revision})
 const mutation=(r:StudioTemplateSummary):StudioMutationRequest=>({...revision(r),expectedVersion:r.version})
 const updateCatalog=async(g:number)=>{const catalog=await studioApi.catalog(scope);if(alive(g))patch({catalog})}
 const updateList=async(g:number)=>{const rows=await studioApi.list(listRequest);if(alive(g))patch({templates:rows});return rows}
 async function assetView(meta:StudioAssetMeta,handle:string):Promise<StudioAssetView>{
  const bytes=await studioApi.read({...scope,kind:'asset',handle,assetId:meta.id})
  const png=meta.mime==='image/png',valid=png?bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v):bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255
  if(!valid)throw new Error('INVALID_STUDIO_ASSET')
  let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));const url='data:'+meta.mime+';base64,'+btoa(binary)
  if(url.length!==meta.chars)throw new Error('INVALID_STUDIO_ASSET')
  return {...meta,handle,url}
 }
 async function adopt(r:StudioTemplateDetail,g:number){
  if(!alive(g)){release(r.assetHandle);return}
  if(r.documentType!==documentType){release(r.assetHandle);throw new Error('INVALID_STUDIO_RESPONSE')}
  const views:StudioAssetView[]=[]
  try{
   for(const a of r.assets){if(!alive(g))throw new Error('CANCELLED');views.push(await assetView(a,r.assetHandle))}
   if(!alive(g))throw new Error('CANCELLED')
  }catch(e){cleanup(views,r.assetHandle,null);throw e}
  cleanup(state.assets,groupHandle,previewHandle);groupHandle=r.assetHandle;previewHandle=null
  const {layout,assets:_,assetHandle:__,...summary}=r
  patch({current:summary,name:r.name,layout,assets:views,dirty:false,previewBytes:null})
 }
 async function run<T>(fn:(g:number)=>Promise<T>):Promise<T|undefined>{
  if(!started||locked)return
  const g=generation;locked=true;patch({busy:true,error:null})
  try{return await fn(g)}catch(e){if(alive(g))patch({error:code(e)});return undefined}
  finally{if(alive(g)){locked=false;patch({busy:false,loading:false})}}
 }
 function handles(){
  const ids=studioReferencedAssets(state.layout),current=new Set(state.assets.filter(x=>ids.has(x.id)).map(x=>x.handle))
  if(ids.size!==state.assets.filter(x=>ids.has(x.id)).length)throw new Error('MISSING_STUDIO_ASSET')
  return [...current]
 }
 async function loadDefault(g:number,rows:readonly StudioTemplateSummary[]){
  const paper=fresh().settings.paper
  const defaults=rows.filter(r=>r.isDefault&&r.status==='ACTIVE'&&r.settings.locale===locale&&r.settings.paper===paper)
  if(defaults.length>1)throw new Error('CONFLICT')
  if(defaults[0])await adopt(await studioApi.get(revision(defaults[0])),g)
 }
 function start(){started=true;generation++;locked=false;state=initial();patch({});void run(async g=>{await updateCatalog(g);if(alive(g)){const rows=await updateList(g);if(alive(g))await loadDefault(g,rows)}})}
 function stop(){started=false;generation++;locked=false;cleanup(state.assets,groupHandle,previewHandle);groupHandle=null;previewHandle=null;state=initial()}
 return {
  getSnapshot:()=>state,subscribe:(f:()=>void)=>{listeners.add(f);return()=>{listeners.delete(f)}},start,stop,
  refresh:()=>run(async g=>{await updateCatalog(g);if(alive(g))await updateList(g)}),
  newDraft:()=>{if(!started||locked)return;cleanup(state.assets,groupHandle,previewHandle);groupHandle=null;previewHandle=null;patch({current:null,name:'',layout:fresh(),assets:[],dirty:false,error:null,previewBytes:null})},
  openDefault:()=>run(async g=>{const rows=await updateList(g);if(!alive(g))return;const paper=fresh().settings.paper;const match=rows.filter(r=>r.isDefault&&r.status==='ACTIVE'&&r.settings.locale===locale&&r.settings.paper===paper);if(match.length>1)throw new Error('CONFLICT');if(match[0])await adopt(await studioApi.get(revision(match[0])),g);else{cleanup(state.assets,groupHandle,previewHandle);groupHandle=null;previewHandle=null;patch({current:null,name:'',layout:fresh(),assets:[],dirty:false,previewBytes:null})}}),
  open:(r:StudioTemplateSummary)=>run(async g=>{await adopt(await studioApi.get(revision(r)),g)}),
  setName:(name:string)=>{if(!locked&&name!==state.name){clearPreview();patch({name:name.slice(0,100),dirty:true})}},
  setLayout:(layout:StudioLayout)=>{if(locked||layout===state.layout)return false;if(!isStudioLayout(layout)){patch({error:'INVALID_STUDIO_LAYOUT'});return false}if(previewHandle)release(previewHandle);previewHandle=null;patch({layout,dirty:true,error:null,previewBytes:null});return true},
  pickAsset:()=>run(async g=>{
   if(state.assets.length>=STUDIO_LIMITS.images)throw new Error('STUDIO_ASSET_LIMIT')
   const r=await studioApi.assetPick(scope);if(!r)return
   if(!alive(g)){release(r.handle);return}
   if(state.assets.reduce((n,x)=>n+x.chars,0)+r.asset.chars>STUDIO_LIMITS.assetChars){release(r.handle);throw new Error('STUDIO_ASSET_LIMIT')}
   let view:StudioAssetView
   try{view=await assetView(r.asset,r.handle)}catch(e){release(r.handle);throw e}
   if(!alive(g)){cleanup([view],null,null);return}
   patch({assets:[...state.assets,view],dirty:true});return view
  }),
  removeAsset:(id:string)=>{if(locked||studioReferencedAssets(state.layout).has(id))return false;const a=state.assets.find(x=>x.id===id);if(!a)return false;const next=state.assets.filter(x=>x.id!==id);if(a.handle!==groupHandle&&!next.some(x=>x.handle===a.handle))release(a.handle);patch({assets:next,dirty:true});return true},
  save:(asName?:string)=>run(async g=>{
   const previous=state.current&&asName===undefined?revision(state.current):null
   if(asName===undefined&&state.current&&state.current.status!=='DRAFT'&&state.current.status!=='ACTIVE')throw new Error('STUDIO_DUPLICATE_REQUIRED')
   const r=await studioApi.save({...listRequest,name:(asName??state.name).trim(),layout:state.layout,assetHandles:handles(),previous,expectedVersion:previous?state.current?.version??null:null})
   await adopt(r,g);if(alive(g))await updateList(g);return r
  }),
  publish:(r:StudioTemplateSummary)=>run(async g=>{if(state.current?.id===r.id&&state.dirty)throw new Error('STUDIO_SAVE_REQUIRED');const next=await studioApi.publish(mutation(r));if(alive(g)){if(state.current?.id===next.id)patch({current:next});await updateList(g)}return next}),
  archive:(r:StudioTemplateSummary)=>run(async g=>{if(state.current?.id===r.id&&state.dirty)throw new Error('STUDIO_SAVE_REQUIRED');const next=await studioApi.archive(mutation(r));if(alive(g)){if(state.current?.id===next.id)patch({current:next});await updateList(g)}return next}),
  makeDefault:(r:StudioTemplateSummary)=>run(async g=>{const next=await studioApi.makeDefault(mutation(r));if(alive(g)){if(state.current?.id===next.id)patch({current:next});await updateList(g)}return next}),
  duplicate:(r:StudioTemplateSummary)=>run(async g=>{const next=await studioApi.duplicate(mutation(r));await adopt(next,g);if(alive(g))await updateList(g);return next}),
  importTemplate:()=>run(async g=>{const r=await studioApi.import(listRequest);if(r){await adopt(r,g);if(alive(g))await updateList(g)}return r}),
  exportTemplate:(r:StudioTemplateSummary)=>run(()=>studioApi.export(revision(r))),
  preview:(source:PrintSource|null=null)=>run(async g=>{
   clearPreview()
   const ref=await studioApi.preview({...listRequest,layout:state.layout,assetHandles:handles(),source})
   if(!alive(g)){release(ref.handle);return}
   try{
    const bytes=await studioApi.read({...scope,kind:'pdf',handle:ref.handle})
    if(!alive(g)){release(ref.handle);return}
    if(bytes.length!==ref.sizeBytes||Date.parse(ref.expiresAt)<=Date.now())throw new Error('INVALID_STUDIO_PDF')
    previewHandle=ref.handle;patch({previewBytes:bytes});return bytes
   }catch(e){release(ref.handle);throw e}
  }),
  clearPreview:()=>{if(!locked)clearPreview()},clearError:()=>patch({error:null})
 }
}
export function useStudioEditor(scope:StudioScope,documentType:string,locale:PrintLocale){
 const store=useMemo(()=>createStudioEditorStore({legalEntityId:scope.legalEntityId,branchId:scope.branchId},documentType,locale),[scope.legalEntityId,scope.branchId,documentType,locale])
 useEffect(()=>{store.start();return()=>store.stop()},[store])
 const state=useSyncExternalStore(store.subscribe,store.getSnapshot)
 return {state,store}
}
