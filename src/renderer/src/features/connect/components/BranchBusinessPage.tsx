// src/renderer/src/features/connect/components/BranchBusinessPage.tsx
import { useEffect,useState } from 'react'
import { ChevronLeft,ChevronRight,RefreshCw,Search,X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { isProductKind,isProductStatus } from '../../../../../shared/contracts/products'
import { BRANCH_BUSINESS_VIEWS, BRANCH_BUSINESS_PAGE_SIZE, isBranchDocumentView, hasBranchPartyName, isBranchBusinessResult, type BranchBusinessView, type BranchBusinessQuery, type BranchBusinessResult, type BranchBusinessRow } from '../../../../../shared/contracts/connect/connect.business'
import { BRANCH_WORKSPACE_METHODS } from '../../../../../shared/contracts/connect/connect.workspace'
import { PARTY_STATUSES, type PartyRecord } from '../../../../../shared/contracts/parties'
import type { CatalogCategory } from '../../../../../shared/contracts/catalog'
import { ensurePartiesTranslations } from '../../parties/routes'
import { ensureCatalogTranslations } from '../../catalog/routes'
import { ensureProductsTranslations } from '../../products/routes'
import CatalogTable, { type CatalogTableColumn } from '../../catalog/components/CatalogTable'
import ProductTable, { type ProductTableRow } from '../../products/components/ProductTable'
import ProductDetails, { type ProductDetailsRecord } from '../../products/components/ProductDetails'
import PartyListTable, { PartyRoleLabels,PartyStatusLabel,type PartyListPresentation } from '../../parties/components/PartyListTable'
import { CategoryName,CategoryStatus,type CategoryPresentationRow } from '../../catalog/components/CategoryPresentation'
import { UnitName,UnitCode } from '../../catalog/components/UnitPresentation'
import {ensureSalesTranslations} from '../../sales/routes'
import {ensurePurchasingTranslations} from '../../purchasing/routes'
import {ensureInventoryTranslations} from '../../inventory/routes'
import {ensureWarehouseTranslations} from '../../warehouses/routes'
import {ensureSalesReturnTranslations} from '../../sales-returns/routes'
import {ensurePurchaseReturnTranslations} from '../../purchase-returns/routes'
import SalesOrderListItems from '../../sales/components/SalesOrderListItems'
import PurchaseOrderTable from '../../purchasing/components/PurchaseOrderTable'
import PurchaseInvoiceListItems from '../../purchasing/components/PurchaseInvoiceListItems'
import InventoryBalanceTable from '../../inventory/components/InventoryBalanceTable'
import WarehouseListIdentity from '../../warehouses/components/WarehouseListIdentity'
import AccountingAccountIdentity from '../../accounting/components/AccountingAccountIdentity'
import BranchBusinessExport from './BranchBusinessExport'
import { actionClass,inputClass,panelClass } from '../connect.ui'
import { useConnectText,connectErrorText,type ConnectText } from '../hooks/useConnectText'

const labels:Readonly<Record<string,keyof ConnectText>>={code:'businessCode',name:'businessName',displayName:'businessName',legalName:'businessLegalName',status:'businessStatus',kind:'businessKind',symbol:'businessSymbol',currencyCode:'businessCurrency',preferredCurrencyCode:'businessCurrency',documentNumber:'businessDocument',customerNameSnapshot:'businessCustomer',supplierNameSnapshot:'businessSupplier',orderDate:'businessDate',invoiceDate:'businessDate',returnDate:'businessDate',physicallyReceivedAt:'businessDate',periodCode:'businessCode',baseCurrencyCode:'businessCurrency',startsAt:'financeStart',endsAt:'financeEnd',accountingDate:'businessDate',baseDebitMinor:'financeBaseDebit',baseCreditMinor:'financeBaseCredit',lineCount:'financeLineCount',journalEntryId:'financeJournalId',lineNumber:'financeLineNumber',accountCodeSnapshot:'businessCode',accountNameSnapshot:'businessName',debitMinor:'financeDebit',creditMinor:'financeCredit',partyNameSnapshot:'financeParty',settlementStatus:'financeSettlement',amountMinor:'financeAmount',allocatedAmountMinor:'financeAllocated',unallocatedAmountMinor:'financeUnallocated',paymentDate:'businessDate',refundDate:'businessDate',targetDocumentNumberSnapshot:'businessDocument',effectiveAt:'businessDate',expenseDate:'businessDate'}
const dateFields=new Set(['orderDate','invoiceDate','returnDate','physicallyReceivedAt','startsAt','endsAt','accountingDate','paymentDate','refundDate','effectiveAt','expenseDate'])
function isoDate(value:string|null):string|null{if(!value)return null;const n=/^-?\d{11,14}$/.test(value)?Number(value):Date.parse(value);return Number.isFinite(n)&&Math.abs(n)<=8640000000000000?new Date(n).toISOString():null}
function display(field:string,value:string|null,locale:string):string{
 if(value===null||value==='')return '—'
 if(dateFields.has(field)){
  const iso=isoDate(value)
  if(iso)return new Date(iso).toLocaleDateString(locale==='fa'?'fa-AF':locale==='ps'?'ps-AF':'en-GB')
 }
 return value
}
type BranchProductRow=ProductTableRow & ProductDetailsRecord
function branchProductRow(row:BranchBusinessRow):BranchProductRow{
 const [code,name,kind,status,trackInventory,,,shortName,isSellable,isPurchasable,hasVariants]=row.values
 if(!code||!name||!isProductKind(kind)||!isProductStatus(status)||![trackInventory,isSellable,isPurchasable,hasVariants].every(v=>v==='0'||v==='1'))throw new Error('CONNECT_CACHE_INVALID')
 return {id:row.id,code,name,kind,status,trackInventory:trackInventory==='1',shortName,isSellable:isSellable==='1',isPurchasable:isPurchasable==='1',hasVariants:hasVariants==='1',variantCount:row.relatedCount??undefined,category:row.categoryName===null?null:{name:row.categoryName},baseUnit:row.unitName===null?null:{name:row.unitName}}
}
type BranchPartyRow=PartyListPresentation & Pick<PartyRecord,'legalName'|'preferredCurrencyCode'>
function branchPartyRow(row:BranchBusinessRow):BranchPartyRow{
 const [code,displayName,legalName,status,preferredCurrencyCode]=row.values
 if(!code||!displayName||!PARTY_STATUSES.some(v=>v===status))throw new Error('CONNECT_CACHE_INVALID')
 return {id:row.id,code,displayName,legalName,preferredCurrencyCode,status:status as PartyRecord['status'],activeRoles:row.activeRoles??undefined}
}
type BranchCategoryRow=CategoryPresentationRow & {id:string;productCount:number|null}
function branchCategoryRow(row:BranchBusinessRow):BranchCategoryRow{
 const [code,name,status,parentCategoryId]=row.values
 if(!code||!name||!(status==='ACTIVE'||status==='INACTIVE'||status==='ARCHIVED'))throw new Error('CONNECT_CACHE_INVALID')
 return {id:row.id,code,name,status:status as CatalogCategory['status'],parentCategoryId,productCount:row.relatedCount}
}
export default function BranchBusinessPage({view,revision,expiresAt,title}:{view:BranchBusinessView;revision:string;expiresAt:number;title:string}):React.JSX.Element{
 const {t,locale}=useConnectText()
 const {t:catalogText}=useTranslation('catalog')
 const {t:partyText}=useTranslation('parties')
 const {t:salesText}=useTranslation('sales'),{t:purchaseText}=useTranslation('purchasing'),{t:warehouseText}=useTranslation('warehouses'),{t:returnText}=useTranslation('salesReturns'),{t:purchaseReturnText}=useTranslation('purchaseReturns')
 const [draft,setDraft]=useState(''),[search,setSearch]=useState(''),[page,setPage]=useState(1),[retry,setRetry]=useState(0)
 const [result,setResult]=useState<{key:string;data:BranchBusinessResult;products:BranchProductRow[];parties:BranchPartyRow[];categories:BranchCategoryRow[]}|null>(null)
 const [error,setError]=useState<{key:string;code:string}|null>(null),[selected,setSelected]=useState<string|null>(null)
 const [translationsReady,setTranslationsReady]=useState(false)
 const key=JSON.stringify([view,revision,page,search,retry])
 useEffect(()=>{ensureCatalogTranslations();ensureProductsTranslations();ensurePartiesTranslations();ensureSalesTranslations();ensurePurchasingTranslations();ensureInventoryTranslations();ensureWarehouseTranslations();ensureSalesReturnTranslations();ensurePurchaseReturnTranslations();setTranslationsReady(true)},[])
 useEffect(()=>{const timer=window.setTimeout(()=>{setSearch(draft.trim());setPage(1);setSelected(null)},250);return()=>clearTimeout(timer)},[draft])
 useEffect(()=>{
  let active=true
  const request:BranchBusinessQuery={view,revision,page,search}
  const load=async()=>{
   try{
    const data=await window.api.rpc.invoke<unknown>(BRANCH_WORKSPACE_METHODS.BUSINESS,request)
    if(!active)return
    if(Date.now()>=expiresAt||!isBranchBusinessResult(data,request))throw new Error('CONNECT_CACHE_INVALID')
    const products=view==='/products'?data.items.map(branchProductRow):[]
    const parties=view==='/parties'?data.items.map(branchPartyRow):[]
    const categories=view==='/catalog/categories'?data.items.map(branchCategoryRow):[]
    setResult({key,data,products,parties,categories});setError(null)
   }catch(e){if(active){setResult(null);setSelected(null);setError({key,code:e instanceof Error?e.message:'UNAVAILABLE'})}}
  }
  void load();return()=>{active=false}
 },[view,revision,page,search,retry,key,expiresAt])
 const current=Date.now()<expiresAt&&result?.key===key?result:null
 const problem=error?.key===key?error.code:null
 const loading=!current&&!problem, data=current?.data
 const product=current?.products.find(row=>row.id===selected)
 const party=current?.parties.find(row=>row.id===selected)
 const category=current?.categories.find(row=>row.id===selected)
 const pages=Math.max(1,Math.ceil((data?.total??0)/BRANCH_BUSINESS_PAGE_SIZE))
 const Previous=locale==='en'?ChevronLeft:ChevronRight,Next=locale==='en'?ChevronRight:ChevronLeft
 const refresh=()=>{setSelected(null);setRetry(v=>v+1)}
 const changePage=(next:number)=>{setSelected(null);setPage(next)}
 const fields:readonly string[]=BRANCH_BUSINESS_VIEWS[view].fields
 const statusLabel=(status:string|null)=>{
  if(!status)return '—'
  if(view==='/sales/orders'||view==='/sales/invoices'||view==='/sales/deliveries')return salesText(`statuses.${status}`,{defaultValue:status})
  if(view==='/purchasing/orders')return purchaseText(`orderStatuses.${status}`,{defaultValue:status})
  if(view==='/purchasing/invoices')return purchaseText(`invoiceStatuses.${status}`,{defaultValue:status})
  if(view==='/purchasing/receipts')return purchaseText(`receiptStatuses.${status}`,{defaultValue:status})
  if(view==='/warehouses')return warehouseText(`statuses.${status}`,{defaultValue:status})
  if(view==='/purchase-returns')return purchaseReturnText(`statuses.${status}`,{defaultValue:status})
  if(view==='/sales-returns'&&(status==='DRAFT'||status==='POSTED'))return returnText(status==='DRAFT'?'statusDraft':'statusPosted')
  return status
 }
 const columns:CatalogTableColumn<BranchBusinessRow>[]=fields.flatMap((field,i)=>{
  if(hasBranchPartyName(view)&&i===3)return [{key:'party',title:t[view==='/sales/orders'?'businessCustomer':'businessSupplier'],render:(row:BranchBusinessRow)=><bdi>{row.partyName??'—'}</bdi>}]
  if(view==='/accounting'&&field==='name')return [{key:field,title:t.businessName,render:(row:BranchBusinessRow)=><AccountingAccountIdentity code={row.values[0]??'—'} name={row.values[1]??'—'} status={row.values[2]??'—'}/>} ]
  if(view==='/accounting'&&(field==='code'||field==='status'))return []
  if(view==='/warehouses'&&field==='name')return [{key:field,title:t.businessName,render:(row:BranchBusinessRow)=><div className="flex items-center gap-3"><WarehouseListIdentity row={{name:row.values[1]??'—',code:row.values[0]??'—'}}/></div>}]
  if(view==='/warehouses'&&field==='code')return []
  return [{key:field,title:t[labels[field]??'businessName'],render:(row:BranchBusinessRow)=><bdi className="break-words">{field==='status'?statusLabel(row.values[i]):display(field,row.values[i],locale)}</bdi>}]
 })
 if(isBranchDocumentView(view))columns.push({key:'lines',title:t.businessCachedLines,render:row=><bdi className="tabular-nums">{row.relatedCount??'—'}</bdi>})
 const operation=data?.items.find(row=>row.id===selected)
 const useSharedOperation=view==='/sales/orders'||view==='/purchasing/orders'||view==='/purchasing/invoices'||view==='/inventory'
 const stockRows=(data?.items??[]).map(row=>({id:row.id,productId:row.values[0]??'—',productName:row.productName,warehouseName:row.warehouseName,identityLabel:[row.values[7],row.values[8],row.values[9]].filter(Boolean).join(' · '),status:row.values[2]??'—',quantityScale:row.values[3]!==null&&/^(?:0|[1-9]\d*)$/.test(row.values[3])?Number(row.values[3]):-1,onHandQuantityScaled:row.values[4],reservedQuantityScaled:row.values[5],availableQuantityScaled:row.values[6]}))
 const salesRows=(data?.items??[]).map(row=>({id:row.id,orderCode:row.values[0]??'—',status:row.values[1]??'—'}))
 const purchaseRows=(data?.items??[]).map(row=>({id:row.id,orderCode:row.values[0]??'—',status:row.values[1]??'—',orderDate:isoDate(row.values[2]),supplierName:row.partyName,expectedLineCount:row.relatedCount}))
 const invoiceRows=(data?.items??[]).map(row=>({id:row.id,invoiceCode:row.values[0]??'—',supplierName:row.values[1],status:row.values[2]??'—',invoiceDate:isoDate(row.values[3]),expectedLineCount:row.relatedCount}))
 const categoryColumns:CatalogTableColumn<BranchCategoryRow>[]=[
  {key:'name',title:catalogText('name'),render:row=><CategoryName row={row} onOpen={()=>setSelected(row.id)}/>},
  {key:'products',title:catalogText('productCount'),render:row=><span className="tabular-nums">{row.productCount??'—'}</span>},
  {key:'status',title:catalogText('status'),render:row=><CategoryStatus row={row}/>}
 ]
 const unitColumns:CatalogTableColumn<BranchBusinessRow>[]=[
  {key:'name',title:catalogText('name'),render:row=><UnitName name={row.values[1]??'—'} symbol={row.values[2]}/>},
  {key:'code',title:catalogText('code'),render:row=><UnitCode code={row.values[0]??'—'}/>},
  {key:'status',title:catalogText('status'),render:row=><span className="text-xs">{row.values[3]==='ACTIVE'?catalogText('active'):row.values[3]==='INACTIVE'?catalogText('inactive'):row.values[3]??'—'}</span>}
 ]
 const detailHeader=<div className="flex items-center justify-between"><h3 className="font-semibold">{t.businessDetails}</h3><button type="button" className={actionClass} onClick={()=>setSelected(null)} aria-label={t.cancel}><X className="size-4"/></button></div>
 const detailFields=(fields:readonly (readonly [string,string|null])[])=><dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">{fields.map(([label,value])=><div key={label}><dt className="text-xs text-content-muted">{label}</dt><dd className="break-words"><bdi>{value??'—'}</bdi></dd></div>)}</dl>
 return <section className="space-y-3"><header><h2 className="text-2xl font-bold tracking-tight text-content">{title}</h2><p className="mt-1 text-xs text-content-secondary">{t.readOnlyWorkspace}</p></header>
 <div className="flex flex-wrap items-center gap-2"><label className="relative min-w-48 flex-1"><Search className="pointer-events-none absolute start-3 top-3 size-4 text-content-muted"/><input type="search" className={`${inputClass} ps-9`} maxLength={120} value={draft} onChange={e=>setDraft(e.target.value)} placeholder={view==='/inventory'?t.businessStockSearch:t.businessSearch} aria-label={view==='/inventory'?t.businessStockSearch:t.businessSearch}/></label><button type="button" className={actionClass} onClick={refresh} disabled={loading}><RefreshCw className="size-4"/>{t.refresh}</button></div>
 {fields.some(field=>field.endsWith('Minor'))&&<p className="text-xs text-content-secondary">{t.financeMinorHint}</p>}
 {problem&&<p role="alert" className="text-sm text-danger">{connectErrorText(t,problem)}</p>}
 {translationsReady&&(useSharedOperation?<section className={`${panelClass} mb-panel mb-connect-panel`} aria-busy={loading}>
 {loading&&<p role="status" className="text-sm text-content-secondary">{catalogText('loading')}</p>}
 {current&&view==='/inventory'&&<><p className="text-xs text-content-secondary">{t.businessStockHint}</p><InventoryBalanceTable items={stockRows} loading={false} error={null} warehouseLabel={t.businessWarehouse}/></>}
 {current&&view==='/sales/orders'&&<SalesOrderListItems items={salesRows} selectedId={selected} onSelect={row=>setSelected(row.id)}/>}
 {current&&view==='/purchasing/orders'&&<PurchaseOrderTable items={purchaseRows} blocked={false} lineCountLabel={t.businessCachedLines} onSelect={row=>setSelected(row.id)}/>}
 {current&&view==='/purchasing/invoices'&&<PurchaseInvoiceListItems items={invoiceRows} lineCountLabel={t.businessCachedLines} onSelect={row=>setSelected(row.id)}/>}
 {current&&view!=='/inventory'&&data?.items.length===0&&<p className="text-sm text-content-secondary">{catalogText('empty')}</p>}
 <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3"><span className="text-xs text-content-secondary">{partyText('pagination.page',{page,total:pages})}</span><div className="flex gap-2"><button className={actionClass} type="button" aria-label={catalogText('previousPage')} disabled={!current||page<=1} onClick={()=>changePage(page-1)}><Previous className="size-4"/></button><button className={actionClass} type="button" aria-label={catalogText('nextPage')} disabled={!current||page>=pages} onClick={()=>changePage(page+1)}><Next className="size-4"/></button></div></footer>
 </section>:view==='/products'?<ProductTable<BranchProductRow> title={title} items={current?.products??[]} loading={loading} error={problem?'table.error':null} page={page} pageSize={BRANCH_BUSINESS_PAGE_SIZE} total={data?.total??0} onPageChange={changePage} onRetry={refresh} onOpen={row=>setSelected(row.id)} canEdit={false}/>:view==='/catalog/categories'?<CatalogTable title={title} items={current?.categories??[]} columns={categoryColumns} getRowId={row=>row.id} loading={loading} error={problem?'loadingError':null} page={page} pageSize={BRANCH_BUSINESS_PAGE_SIZE} total={data?.total??0} onPageChange={changePage} onRetry={refresh}/>:view==='/parties'?<section aria-busy={loading} className="mb-panel overflow-hidden rounded-app-lg border border-line bg-surface">
 <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3"><h2 className="text-sm font-semibold text-content">{partyText('sections.list')}</h2>{current&&<span className="text-xs text-content-secondary">{partyText('pagination.total',{count:data?.total??0})}</span>}</div>
 {current&&<PartyListTable items={current.parties} onOpen={row=>setSelected(row.id)}/>}
 {loading&&<p role="status" className="p-4 text-sm text-content-secondary">{partyText('messages.loading')}</p>}
 {current&&current.parties.length===0&&<p className="p-4 text-sm text-content-secondary">{partyText('messages.empty')}</p>}
 <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3"><span className="text-xs text-content-secondary">{partyText('pagination.page',{page,total:pages})}</span><div className="flex gap-2"><button className={actionClass} type="button" aria-label={catalogText('previousPage')} disabled={!current||page<=1} onClick={()=>changePage(page-1)}><Previous className="size-4"/></button><button className={actionClass} type="button" aria-label={catalogText('nextPage')} disabled={!current||page>=pages} onClick={()=>changePage(page+1)}><Next className="size-4"/></button></div></footer>
 </section>:<CatalogTable title={title} items={data?.items??[]} columns={view==='/catalog/units'?unitColumns:columns} getRowId={row=>row.id} loading={loading} error={problem?'loadingError':null} page={page} pageSize={BRANCH_BUSINESS_PAGE_SIZE} total={data?.total??0} onPageChange={changePage} onRetry={refresh} onRowActivate={isBranchDocumentView(view)||view==='/warehouses'?row=>setSelected(row.id):undefined} selectedRowId={selected}/>)}
 {current&&data&&data.items.length>0&&<BranchBusinessExport key={key} query={{view,revision,page,search}}/>}
 {operation&&isBranchDocumentView(view)&&<section className={`${panelClass} mb-panel mb-connect-panel`}>{detailHeader}{detailFields([...fields.flatMap((field,i):[string,string|null][]=>hasBranchPartyName(view)&&i===3?[[t[view==='/sales/orders'?'businessCustomer':'businessSupplier'],operation.partyName]]:[[t[labels[field]??'businessName'],field==='status'?statusLabel(operation.values[i]):display(field,operation.values[i],locale)]]),[t.businessCachedLines,operation.relatedCount===null?null:String(operation.relatedCount)]])}<p className="text-xs text-content-secondary">{t.businessPartial}</p></section>}
 {operation&&view==='/warehouses'&&<section className={`${panelClass} mb-panel mb-connect-panel`}>{detailHeader}{detailFields([[t.businessCode,operation.values[0]],[t.businessName,operation.values[1]],[t.businessStatus,statusLabel(operation.values[2])]])}<p className="text-xs text-content-secondary">{t.businessPartial}</p></section>}
 {product&&<section className={`${panelClass} mb-panel mb-connect-panel`}>{detailHeader}<ProductDetails product={product}/><p className="text-xs text-content-secondary">{t.businessPartial}</p></section>}
 {party&&<section className={`${panelClass} mb-panel mb-connect-panel`}>{detailHeader}{detailFields([[partyText('fields.displayName'),party.displayName],[t.businessCode,party.code],[partyText('fields.legalName'),party.legalName],[partyText('fields.preferredCurrencyCode'),party.preferredCurrencyCode]])}<PartyStatusLabel party={party}/><PartyRoleLabels party={party}/><p className="text-xs text-content-secondary">{t.businessPartial}</p></section>}
 {category&&<section className={`${panelClass} mb-panel mb-connect-panel`}>{detailHeader}{detailFields([[catalogText('name'),category.name],[catalogText('code'),category.code],[catalogText('productCount'),category.productCount===null?null:String(category.productCount)]])}<CategoryStatus row={category}/><p className="text-xs text-content-secondary">{t.businessPartial}</p></section>}
 </section>
}
