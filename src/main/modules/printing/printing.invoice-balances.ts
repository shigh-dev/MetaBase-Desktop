import type { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import { authorizePartyOpening, requirePartyOpeningScope } from '../accounting/accounting.party-opening.setup'
import { readPartyFinancialAccounts } from '../parties/parties.financial-account.service'
import { loadInvoice as loadSale } from '../sales/sales.settlement.service'
import { loadInvoice as loadPurchase } from '../purchasing/purchasing.settlement.service'
import { readVerifiedSalesReturnCredits } from '../sales-returns/sales-returns.posting'
import { authorizeSalesOperation, SALES_PERMISSIONS } from '../sales/sales.permission-definitions'
import { authorizePurchasingOperation, PURCHASING_PERMISSIONS } from '../purchasing/purchasing.permission-definitions'
import { canSeeSensitiveSalesCustomers } from '../sales/sales.deliveries.draft.service'
import { verifySalesCustomer, verifySalesScope } from '../sales/sales.orders.eligibility'
import { mayViewSensitiveInvoiceSupplier } from '../purchasing/purchasing.invoices.service'
import { verifyPurchaseSupplier, verifyPurchaseOrderScope } from '../purchasing/purchasing.orders.eligibility'
import { partyAccountNormalMinor } from '../../../shared/contracts/party-accounts'
import { formatPrintScaled, invoiceAccountTables, type PrintFieldGroup, type PrintTable, type InvoiceAccountTableRow } from '../../../shared/contracts/printing/printing-document'
import type { PrintLocale } from '../../../shared/contracts/printing/printing-template'
import type { PrintSource } from '../../../shared/contracts/printing/printing'

type Tx = Prisma.TransactionClient
type Scope = {tenantId:string;legalEntityId:string;branchId:string}
type Kind = 'SALE'|'PURCHASE'
export type AccountPosition = {currencyCode:string;minorUnits:number;beforeMinor:string|null;currentMinor:string}
export type InvoicePrintTotal = {currencyCode:string;minorUnits:number;totalMinor:bigint}
type Settlement = {currencyCode:string;total:bigint;paid:bigint;credited:bigint;refunded:bigint;outstanding:bigint;credit:bigint;paymentIds:readonly string[]}
type Details = {positions:readonly AccountPosition[]|null;settlement:Settlement|null}
const fail=():never=>{throw new RpcFault('CONFLICT')}
const unavailable=(e:unknown)=>e instanceof RpcFault&&(e.code==='CONFLICT'||e.code==='UNAVAILABLE'||e.code==='INVALID_REQUEST')
const until=(date:Date)=>Number.isFinite(date.getTime())
/** Use the same branch-scoped account balances as the financial statement.
 * Prior means actually posted before this invoice; do not guess the order of unrelated
 * entries posted in the identical millisecond. The current balance is the ledger now. */
export async function readInvoiceAccountPositions(tx:Tx,scope:Scope,partyId:string,kind:Kind,id:string,postedAt:Date,paymentIds:readonly string[]=[]):Promise<AccountPosition[]>{
  if(!until(postedAt))return fail()
  const accountType=kind==='SALE'?'RECEIVABLE':'PAYABLE'
  const all=await readPartyFinancialAccounts(tx,scope,[partyId])
  const accounts=(all.get(partyId)??[]).filter(a=>a.accountType===accountType)
  if(!accounts.length||accounts.length>100)return fail()
  const ids=accounts.map(a=>a.id),entity={tenantId:scope.tenantId,legalEntityId:scope.legalEntityId}
  const entry={...scope,status:{in:['POSTED','REVERSED'] as ('POSTED'|'REVERSED')[]}}
  const where={...entity,partyAccountId:{in:ids},entry}
  const invalid=await tx.journalLine.findFirst({where:{...where,OR:[{debitMinor:{lt:0n}},{creditMinor:{lt:0n}},{debitMinor:{gt:0n},creditMinor:{gt:0n}},{entry:{...entry,OR:[{postedAt:null},{postingHash:null}]}}]},select:{id:true}})
  if(invalid)return fail()
  // Explicit null branches avoid SQL NOT/NULL ambiguity for unrelated journal entries.
  const otherInvoice=kind==='SALE'?{OR:[{salesInvoiceId:null},{salesInvoiceId:{not:id}}]}:{OR:[{purchaseInvoiceId:null},{purchaseInvoiceId:{not:id}}]}
  const otherPayment=paymentIds.length?{OR:[{paymentId:null},{paymentId:{notIn:[...paymentIds]}}]}:{}
  const [prior,ties]=await Promise.all([
    tx.journalLine.groupBy({by:['partyAccountId','currencyCode'],where:{...where,entry:{...entry,postedAt:{lt:postedAt}}},_sum:{debitMinor:true,creditMinor:true}}),
    tx.journalLine.groupBy({by:['partyAccountId','currencyCode'],where:{...where,entry:{...entry,postedAt,AND:[otherInvoice,otherPayment]}},_count:{_all:true}})
  ])
  const key=(a:{partyAccountId:string|null;currencyCode:string})=>JSON.stringify([a.partyAccountId,a.currencyCode])
  const by=new Map(prior.map(a=>[key(a),a._sum])),ambiguous=new Set(ties.map(key))
  const allowed=new Set(accounts.map(a=>key({partyAccountId:a.id,currencyCode:a.currencyCode})))
  if([...by.keys(),...ambiguous].some(k=>!allowed.has(k)))return fail()
  return accounts.map(a=>{
    if(!Number.isInteger(a.currencyMinorUnits)||a.currencyMinorUnits<0||a.currencyMinorUnits>6)return fail()
    const k=key({partyAccountId:a.id,currencyCode:a.currencyCode}),v=by.get(k)
    return {currencyCode:a.currencyCode,minorUnits:a.currencyMinorUnits,beforeMinor:ambiguous.has(k)?null:partyAccountNormalMinor(accountType,v?.debitMinor??0n,v?.creditMinor??0n).toString(),currentMinor:a.balanceMinor}
  })
}
/** Rechecked at preview and whenever a protected print artifact is read. */
export async function authorizeInvoiceBalanceAccess(ctx:RpcContext,s:PrintSource){
  const a=await authorizePartyOpening(ctx,s,false),db=await connectDatabase()
  await db.$transaction(tx=>requirePartyOpeningScope(tx,a,s))
  return a
}
const same=(a:{tenantId:string;userId:string;sessionId:string;deviceId:string;membershipId:string},b:typeof a)=>a.tenantId===b.tenantId&&a.userId===b.userId&&a.sessionId===b.sessionId&&a.deviceId===b.deviceId&&a.membershipId===b.membershipId
/** Financial access is additional to the already-authorized invoice read. A user
 * without financial access keeps the original invoice output, with no account fields. */
export async function loadInvoicePrintBalances(ctx:RpcContext,s:PrintSource,kind:Kind,invoiceId:string,partyId:string,totals:readonly InvoicePrintTotal[]):Promise<Details|null>{
  try{
    const a=await authorizeInvoiceBalanceAccess(ctx,s),db=await connectDatabase()
    const actor=kind==='SALE'?await authorizeSalesOperation(ctx,SALES_PERMISSIONS.INVOICES_VIEW,s.legalEntityId,s.branchId):await authorizePurchasingOperation(ctx,PURCHASING_PERMISSIONS.INVOICES_VIEW,s.legalEntityId,s.branchId)
    if(!same(a,actor))throw new RpcFault('ACCESS_DENIED')
    const sensitive=kind==='SALE'?await canSeeSensitiveSalesCustomers(ctx):await mayViewSensitiveInvoiceSupplier(ctx)
    const q={legalEntityId:s.legalEntityId,branchId:s.branchId,invoiceId},scope={tenantId:a.tenantId,legalEntityId:s.legalEntityId,branchId:s.branchId}
    return await db.$transaction(async tx=>{
      await requirePartyOpeningScope(tx,a,s)
      if(kind==='SALE'){await verifySalesScope(tx,actor,s.legalEntityId,s.branchId);await verifySalesCustomer(tx,actor,partyId,sensitive)}
      else {await verifyPurchaseOrderScope(tx,actor,s.legalEntityId,s.branchId);await verifyPurchaseSupplier(tx,actor,partyId,sensitive)}
      const invoice=kind==='SALE'?await tx.salesInvoice.findFirst({where:{...scope,id:invoiceId,customerPartyId:partyId,status:'POSTED'},select:{postedAt:true}}):await tx.purchaseInvoice.findFirst({where:{...scope,id:invoiceId,supplierPartyId:partyId,status:'POSTED'},select:{postedAt:true}})
      if(!invoice?.postedAt)return fail()
      let settlement:Settlement|null=null
      try{
        if(totals.length===1){
          if(kind==='SALE'){
            const v=await loadSale(tx,actor,q,readVerifiedSalesReturnCredits)
            if(v.customerId!==partyId)return fail()
            settlement={currencyCode:v.currencyCode,total:v.total,paid:v.paid,credited:v.credited,refunded:v.refunded,outstanding:v.outstanding,credit:v.customerCredit,paymentIds:v.payments.map(p=>p.id)}
          }else{
            const v=await loadPurchase(tx,actor,q)
            if(v.invoice.supplierPartyId!==partyId)return fail()
            settlement={currencyCode:v.currencyCode,total:v.total,paid:v.paid,credited:v.credited,refunded:v.refunded,outstanding:v.outstanding,credit:v.supplierCredit,paymentIds:v.payments.map(p=>p.id)}
          }
          if(!settlement||settlement.currencyCode!==totals[0]!.currencyCode||settlement.total!==totals[0]!.totalMinor||settlement.total-settlement.paid-settlement.credited+settlement.refunded!==settlement.outstanding-settlement.credit)return fail()
        }
      }catch(e){if(!unavailable(e))throw e;settlement=null}
      let positions:AccountPosition[]|null=null
      try{positions=await readInvoiceAccountPositions(tx,scope,partyId,kind,invoiceId,invoice.postedAt,settlement?.paymentIds)}catch(e){if(!unavailable(e))throw e}
      return {settlement,positions}
    },{timeout:45000})
  }catch(e){if(e instanceof RpcFault&&e.code==='ACCESS_DENIED')return null;if(unavailable(e))return {positions:null,settlement:null};throw e}
}
export const invoiceBalanceWords={
 fa:{title:'خلاصه حساب طرف تجاری',total:'مجموع فاکتور',paid:'پرداخت همین فاکتور',returned:'اعتبار برگشت کالا',refunded:'بازپرداخت',remaining:'باقی‌مانده همین فاکتور',credit:'اعتبار این فاکتور',before:'مانده حساب قبل از ثبت فاکتور',after:'مانده حساب فعلی (زمان چاپ)',asOf:'زمان تهیه حساب (UTC)',status:'وضعیت تسویه',full:'تسویه کامل',partial:'تسویه جزئی',unpaid:'نسیه / پرداخت نشده',unknown:'تأیید نشده',note:'مانده شعبه در زمان چاپ؛ منفی = اعتبار معکوس؛ — = تأیید نشده یا نامربوط.'},
 ps:{title:'د سوداګریز لوري حساب لنډیز',total:'د بل ټول مبلغ',paid:'د همدې بل تادیه',returned:'د بېرته ستنولو اعتبار',refunded:'بېرته تادیه',remaining:'د همدې بل پاتې مبلغ',credit:'د دې بل اعتبار',before:'له بل مخکې د حساب پاتې',after:'اوسنی حساب (د چاپ پر وخت)',asOf:'د حساب وخت (UTC)',status:'د تصفیې حالت',full:'بشپړه تصفیه',partial:'جزوي تصفیه',unpaid:'پور / نه دی تادیه شوی',unknown:'نه دی تایید شوی',note:'د چاپ پر وخت د څانګې حساب؛ منفي = مخالف اعتبار؛ — = نه تایید شوی یا نامربوط.'},
 en:{title:'Trade account summary',total:'Invoice total',paid:'Payments on this invoice',returned:'Return credit',refunded:'Refunds',remaining:'Outstanding on this invoice',credit:'Credit on this invoice',before:'Account balance before posting',after:'Current account balance (at print)',asOf:'Account as of (UTC)',status:'Settlement status',full:'Fully settled',partial:'Partially settled',unpaid:'Credit / unpaid',unknown:'Unverified',note:'Branch balance at print; negative = opposite credit; — = unverified or not applicable.'}
} as const
export function invoiceBalanceSummary(locale:PrintLocale,totals:readonly InvoicePrintTotal[],details:Details):PrintFieldGroup{
  const t=invoiceBalanceWords[locale],s=details.settlement
  const money=(v:bigint|string,scale:number,currency:string)=>formatPrintScaled(v.toString(),scale)+' '+currency
  const invoiceAmounts=(value:(s:Settlement)=>bigint)=>totals.map(r=>s&&s.currencyCode===r.currencyCode?money(value(s),r.minorUnits,r.currencyCode):'— '+r.currencyCode).join('\n')
  const byCurrency=new Map((details.positions??[]).map(a=>[a.currencyCode,a]))
  const currencies=[...new Set([...totals.map(a=>a.currencyCode),...(details.positions??[]).map(a=>a.currencyCode)])]
  const positions=(when:'beforeMinor'|'currentMinor')=>currencies.map(code=>{
    const a=byCurrency.get(code),value=a?.[when]
    return a&&value!==null&&value!==undefined?money(value,a.minorUnits,code):'— '+code
  }).join('\n')||'—'
  const field=(key:string,label:string,value:string)=>({key,label,value,direction:'ltr' as const})
  return {title:t.title,fields:[
    field('total',t.total,totals.map(a=>money(a.totalMinor,a.minorUnits,a.currencyCode)).join('\n')),
    field('paid',t.paid,invoiceAmounts(v=>v.paid)),
    ...(s&&s.credited>0n?[field('returned',t.returned,invoiceAmounts(v=>v.credited))]:[]),
    ...(s&&s.refunded>0n?[field('refunded',t.refunded,invoiceAmounts(v=>v.refunded))]:[]),
    field('remaining',t.remaining,invoiceAmounts(v=>v.outstanding)),
    ...(s&&s.credit>0n?[field('credit',t.credit,invoiceAmounts(v=>v.credit))]:[]),
    field('before',t.before,positions('beforeMinor')),
    field('after',t.after,positions('currentMinor')),
    {key:'status',label:t.status,value:!s?t.unknown:s.outstanding===0n?t.full:s.paid-s.refunded+s.credited>0n?t.partial:t.unpaid}
  ]}
}

/** Format exact native amounts as separate currency rows. Other account currencies
 * do not acquire amounts or settlement status from this invoice. */
export function invoiceBalanceTables(locale:PrintLocale,totals:readonly InvoicePrintTotal[],details:Details):PrintTable[]{
  const t=invoiceBalanceWords[locale],s=details.settlement
  const accounts=new Map((details.positions??[]).map(p=>[p.currencyCode,p]))
  const codes=[...new Set([...totals.map(x=>x.currencyCode),...accounts.keys()])]
  const rows:InvoiceAccountTableRow[]=codes.map(currencyCode=>{
    const total=totals.find(x=>x.currencyCode===currencyCode),a=accounts.get(currencyCode)
    const v=total&&s?.currencyCode===currencyCode?s:null
    const fmt=(n:bigint|string|null|undefined,scale:number)=>n==null?'—':formatPrintScaled(n.toString(),scale)
    const bill=(n:bigint|null|undefined)=>fmt(n,total?.minorUnits??0)
    return {
      currencyCode,total:bill(total?.totalMinor),paid:bill(v?.paid),remaining:bill(v?.outstanding),
      before:fmt(a?.beforeMinor,a?.minorUnits??0),after:fmt(a?.currentMinor,a?.minorUnits??0),
      status:!total?'—':!v?t.unknown:v.outstanding===0n?t.full:v.paid-v.refunded+v.credited>0n?t.partial:t.unpaid,
      ...(v&&v.credited>0n?{returned:bill(v.credited)}:{}),
      ...(v&&v.refunded>0n?{refunded:bill(v.refunded)}:{}),
      ...(v&&v.credit>0n?{credit:bill(v.credit)}:{})
    }
  })
  return invoiceAccountTables(locale,rows)
}
