import {RpcFault} from '../../platform/ipc/rpc-router'
import type {PrintProvider} from '../printing/printing.providers'
import {partyFinancialAccountService} from './parties.financial-account.service'
import {formatPrintScaled,formatPrintDate} from '../../../shared/contracts/printing/printing-document'
import {labels} from './parties.document-print'
import {isPaymentId} from '../../../shared/contracts/payments/payment-common'
const read=async(ctx:Parameters<PrintProvider['load']>[0],s:Parameters<PrintProvider['load']>[1])=>{
 const f=s.filters
 if(!f||s.documentId||Object.keys(f).some(k=>!['partyId','accountId','page'].includes(k))||!isPaymentId(f.partyId)||!isPaymentId(f.accountId)||typeof f.page!=='string'||!/^[1-9]\d{0,5}$/.test(f.page))throw new RpcFault('INVALID_REQUEST')
 return partyFinancialAccountService.statement(ctx,{legalEntityId:s.legalEntityId,branchId:s.branchId,partyId:f.partyId,accountId:f.accountId,page:Number(f.page),pageSize:20})
}
const provider:PrintProvider={type:'parties.statement',async authorize(ctx,s){await read(ctx,s)},async load(ctx,s,settings){
 const d=await read(ctx,s),t=labels(settings.locale),money=(v:string)=>formatPrintScaled(v,d.account.currencyMinorUnits)+' '+d.account.currencyCode
 return {title:t.statement,branding:{name:'MetaBase',lines:[]},subtitle:d.account.accountCode+' · '+d.account.accountType+' · '+d.account.currencyCode,metadata:{title:t.page,fields:[{key:"page",label:t.page,value:d.page+' / '+Math.max(1,Math.ceil(d.total/d.pageSize))},{key:"balance",label:t.balance,value:money(d.account.balanceMinor)}]},tables:[{key:"transactions",title:t.statement,columns:[{key:"date",title:t.date,weight:1,direction:'ltr'},{key:"number",title:t.code,weight:2},{key:"debit",title:t.debit,weight:1,align:'end'},{key:"credit",title:t.credit,weight:1,align:'end'},{key:"before",title:t.before,weight:1,align:'end',direction:'ltr'},{key:"balance",title:t.after,weight:1,align:'end',direction:'ltr'}],rows:d.items.map(r=>[formatPrintDate(r.accountingDate),r.documentNumber??r.journalId,money(r.debitMinor),money(r.creditMinor),money((BigInt(r.balanceAfterMinor)-(d.account.accountType==='RECEIVABLE'?BigInt(r.debitMinor)-BigInt(r.creditMinor):BigInt(r.creditMinor)-BigInt(r.debitMinor))).toString()),money(r.balanceAfterMinor)]),emptyText:'—'}],footer:['MetaBase']}
}}
export default provider
