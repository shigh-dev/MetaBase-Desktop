// src/main/modules/connect/connect.business-query.ts
import { performance } from 'node:perf_hooks'
import { BRANCH_SUMMARY_DATASETS, type BranchSummary, BRANCH_BUSINESS_VIEWS, BRANCH_BUSINESS_PAGE_SIZE, BRANCH_DOCUMENT_LINES, isBranchDocumentView, hasBranchPartyName, type BranchBusinessQuery, type BranchBusinessResult, type BranchBusinessRow } from '../../../shared/contracts/connect/connect.business'
import { PARTY_ROLE_TYPES, PARTY_ROLE_STATUSES, type PartyRoleType } from '../../../shared/contracts/party-roles'
import type { ConnectDataset } from '../../../shared/contracts/connect/connect.datasets'
import type { ConnectCache } from './connect.cache'
import { datasetSpec } from './connect.datasets'

// Yield periodically, bound scan cost, and fail rather than returning a partial or invented total.
const MAX_SCAN_PAGES=4096, MAX_SCAN_MS=8000
function scopedScanner(cache:ConnectCache,revision:string,authorize:()=>Promise<void>){
 const initial=cache.workspaceSnapshot(),info=initial.info
 if(!info||initial.revision!==revision)throw new Error('CONNECT_CACHE_UNAVAILABLE')
 let pages=0;const started=performance.now()
 const check=async()=>{await authorize();if(Date.now()>=info.expiresAt||cache.workspaceSnapshot().revision!==revision)throw new Error('CONNECT_CACHE_UNAVAILABLE')}
 const scan=async(dataset:ConnectDataset,fields:readonly string[],visit:(id:string,cells:(string|null)[])=>boolean)=>{
  if(!info.datasets.includes(dataset))return
  const columns=datasetSpec(dataset).columns,indexes=fields.map(f=>columns.indexOf(f))
  if(columns[0]!=='id'||indexes.some(i=>i<0))throw new Error('CONNECT_CACHE_INVALID')
  for(let index=0;;index++){
   if(++pages>MAX_SCAN_PAGES||performance.now()-started>MAX_SCAN_MS)throw new Error('CONNECT_TIMEOUT')
   if(pages%8===1){await new Promise<void>(resolve=>setImmediate(resolve));await check()}
   const page=cache.read(dataset,index)
   if(page.capturedAt!==info.capturedAt||page.columns.length!==columns.length||page.columns.some((c,i)=>c!==columns[i]))throw new Error('CONNECT_CACHE_INVALID')
   for(const row of page.rows){const id=row[0];if(!id)throw new Error('CONNECT_CACHE_INVALID');if(!visit(id,indexes.map(i=>row[i])))return}
   if(page.nextIndex===null)break
   if(page.nextIndex!==index+1)throw new Error('CONNECT_CACHE_INVALID')
  }
 }
 return {info,scan,check}
}
export async function queryBranchSummary(cache:ConnectCache,revision:string,authorize:()=>Promise<void>):Promise<BranchSummary>{
 const {info,scan,check}=scopedScanner(cache,revision,authorize)
 const counts:BranchSummary['counts']={Product:null,SalesInvoice:null,PurchaseInvoice:null,StockBalance:null,Payment:null,JournalEntry:null}
 for(const dataset of BRANCH_SUMMARY_DATASETS){
  if(!info.datasets.includes(dataset))continue
  const cached=cache.rowCount(dataset,revision);if(cached!==null){counts[dataset]=cached;continue}
  let total=0;await scan(dataset,[],()=>{total++;return true});counts[dataset]=total
 }
 await check();return {revision,counts}
}
export async function queryBranchBusiness(cache:ConnectCache,q:BranchBusinessQuery,authorize:()=>Promise<void>):Promise<BranchBusinessResult>{
 const {info,scan,check}=scopedScanner(cache,q.revision,authorize)
 const spec=BRANCH_BUSINESS_VIEWS[q.view]
 if(!info.datasets.includes(spec.dataset))throw new Error('CONNECT_CACHE_UNAVAILABLE')
 const items:BranchBusinessRow[]=[];let total=0
 const term=q.search.trim().toLowerCase(),start=(q.page-1)*BRANCH_BUSINESS_PAGE_SIZE
 // Product foreign keys and flags are not searchable. Other lists search their displayed fields.
 await scan(spec.dataset,spec.fields,(id,values)=>{
  const searchable=q.view==='/products'?values.slice(0,2):q.view==='/catalog/categories'?values.slice(0,3):q.view==='/inventory'?values.slice(0,3):hasBranchPartyName(q.view)?values.slice(0,-1):values
  if(term&&!searchable.some(v=>v?.toLowerCase().includes(term)))return true
  if(total>=start&&items.length<BRANCH_BUSINESS_PAGE_SIZE)items.push({id,values,categoryName:null,unitName:null,relatedCount:null,activeRoles:null,partyName:null,productName:null,warehouseName:null})
  total++;return true
 })
 if(q.view==='/products'){
  for(const [dataset,pos,key] of [['Category',5,'categoryName'],['Unit',6,'unitName']] as const){
   const needed=new Set(items.map(row=>row.values[pos]).filter((v):v is string=>!!v))
   if(needed.size)await scan(dataset,['name'],(id,cells)=>{if(needed.delete(id))for(const row of items)if(row.values[pos]===id)row[key]=cells[0];return needed.size>0})
  }
 }
 // Related counts and roles use the same authenticated, pinned cache generation.
 const byId=new Map(items.map(row=>[row.id,row]))
 if(items.length&&(q.view==='/products'||q.view==='/catalog/categories')){
  const [dataset,foreignKey]=q.view==='/products'?['ProductVariant','productId'] as const:['Product','categoryId'] as const
  if(info.datasets.includes(dataset)){
   for(const item of items)item.relatedCount=0
   await scan(dataset,[foreignKey],(_id,[parent])=>{const item=parent?byId.get(parent):undefined;if(item&&item.relatedCount!==null)item.relatedCount++;return true})
  }
 }
 if(items.length&&q.view==='/parties'&&info.datasets.includes('PartyRole')){
  for(const item of items)item.activeRoles=[]
  await scan('PartyRole',['partyId','roleType','status'],(_id,[parent,role,status])=>{
   const item=parent?byId.get(parent):undefined
   if(!item)return true
   if(!PARTY_ROLE_TYPES.includes(role as PartyRoleType)||!PARTY_ROLE_STATUSES.some(s=>s===status))throw new Error('CONNECT_CACHE_INVALID')
   if(status==='ACTIVE'&&item.activeRoles&&!item.activeRoles.includes(role as PartyRoleType))item.activeRoles.push(role as PartyRoleType)
   return true
  })
  for(const item of items)item.activeRoles?.sort()
 }
 if(items.length&&isBranchDocumentView(q.view)){
  const [dataset,foreignKey]=BRANCH_DOCUMENT_LINES[q.view]
  if(info.datasets.includes(dataset)){
   for(const item of items)item.relatedCount=0
   await scan(dataset,[foreignKey],(_id,[parent])=>{const item=parent?byId.get(parent):undefined;if(item&&item.relatedCount!==null)item.relatedCount++;return true})
  }
 }
 // Resolve names only for the current page, never from the local database.
 const join=async(dataset:ConnectDataset,field:string,pos:number,key:'partyName'|'productName'|'warehouseName')=>{
  const needed=new Set(items.map(item=>item.values[pos]).filter((v):v is string=>!!v))
  if(needed.size)await scan(dataset,[field],(id,[name])=>{if(needed.delete(id))for(const item of items)if(item.values[pos]===id)item[key]=name;return needed.size>0})
 }
 if(hasBranchPartyName(q.view))await join('Party','displayName',3,'partyName')
 if(q.view==='/inventory'){
  await join('Product','name',0,'productName');await join('Warehouse','name',1,'warehouseName')
 }
 await check()
 return {view:q.view,revision:q.revision,page:q.page,search:q.search,total,items}
}
