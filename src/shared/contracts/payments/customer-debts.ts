// src/shared/contracts/payments/customer-debts.ts
import { isPaymentObject, paymentKeys, isPaymentScope, isPaymentId, isPaymentMinor, isPaymentKey, isPaymentText } from './payment-common'
import { isPaymentMovementKind,type PaymentMovementKind } from './payment-display'
import type { PaymentBranchScope } from './payment-common'
export const CUSTOMER_DEBT_METHODS = { LIST:'payments.debts.list', DETAIL:'payments.debts.detail', POST:'payments.debts.post', PRINT:'payments.debts.print', CASH:'payments.debts.cash' } as const
export interface DebtScope extends PaymentBranchScope { accountId: string }
export interface DebtPost extends DebtScope { amountMinor: string; expectedBalanceMinor: string; invoiceId?: string; description?: string; idempotencyKey: string }
export interface DebtInvoice { id:string; code:string; date:string; totalMinor:string; paidMinor:string; creditedMinor:string; outstandingMinor:string }
export interface DebtReceipt { id:string; code:string; date:string; amountMinor:string; currencyCode:string; minorUnits:number; name:string; customerCode:string; description:string|null; storeName?:string; receiver?:string; phone?:string; invoiceId:string|null; beforeMinor:string|null; afterMinor:string|null }
export interface DebtAccount { accountId:string; customerId:string; name:string; code:string; phone:string|null; currencyCode:string; minorUnits:number; balanceMinor:string; invoiceOutstandingMinor:string; generalPaidMinor:string; invoices:DebtInvoice[]; receipts:DebtReceipt[]; statement:{id:string;code:string;date:string;deltaMinor:string;balanceMinor:string;kind:string}[] }
export interface DebtList { accounts:DebtAccount[]; totals:{currencyCode:string;minorUnits:number;amountMinor:string}[] }
export const isDebtList = (v:unknown):v is PaymentBranchScope => isPaymentObject(v)&&paymentKeys(v,['legalEntityId','branchId'])&&isPaymentScope(v)
export const isDebtScope = (v:unknown):v is DebtScope => isPaymentObject(v)&&paymentKeys(v,['legalEntityId','branchId','accountId'])&&isPaymentScope(v)&&isPaymentId(v.accountId)
export const isDebtPost = (v:unknown):v is DebtPost => isPaymentObject(v)&&paymentKeys(v,['legalEntityId','branchId','accountId','amountMinor','expectedBalanceMinor','idempotencyKey'],['invoiceId','description'])&&isPaymentScope(v)&&isPaymentId(v.accountId)&&isPaymentMinor(v.amountMinor)&&isPaymentMinor(v.expectedBalanceMinor)&&isPaymentKey(v.idempotencyKey)&&(v.invoiceId===undefined||isPaymentId(v.invoiceId))&&(v.description===undefined||isPaymentText(v.description,1,500))
export type DebtPrintResult = import('../printing/printing-jobs').PrintArtifactRef
export interface DebtPrint extends PaymentBranchScope { paymentId:string; locale:'fa'|'ps'|'en'; paper:'A4'|'A5'|'80mm' }
export const isDebtPrint = (v:unknown):v is DebtPrint => isPaymentObject(v)&&paymentKeys(v,['legalEntityId','branchId','paymentId','locale','paper'])&&isPaymentScope(v)&&isPaymentId(v.paymentId)&&['fa','ps','en'].some(x=>x===v.locale)&&['A4','A5','80mm'].some(x=>x===v.paper)

export interface DebtCash { balance:import('../dashboard/dashboard').DashboardMoney; movements:{id:string;code:string;date:string;source:string;invoiceCode?:string|null;movementKind?:PaymentMovementKind;currencyCode:string;minorUnits:number;inMinor:string;outMinor:string}[]; more:boolean }

// Legacy customer-account receipts are never allocated to individual invoices. New paper and loan settlements use PARTY_SETTLEMENT_METHODS; do not include their allocations in this invoice-only calculation.
export function calculateCustomerAccountBalance(invoices: readonly {total:bigint;paid:bigint;credited:bigint}[], accountReceipts:readonly bigint[]):bigint {
  return invoices.reduce((balance,invoice)=>balance+invoice.total-invoice.paid-invoice.credited,0n)-accountReceipts.reduce((sum,amount)=>sum+amount,0n)
}

// Fail closed on malformed cash responses rather than displaying invented amounts.
export function isDebtCash(v:unknown):v is DebtCash{
 if(!isPaymentObject(v)||!isPaymentObject(v.balance)||!Array.isArray(v.movements)||v.movements.length>500||typeof v.more!=='boolean')return false
 const unsigned=(x:unknown)=>typeof x==='string'&&/^(?:0|[1-9][0-9]{0,19})$/.test(x)
 const signed=(x:unknown)=>typeof x==='string'&&/^(?:0|-?[1-9][0-9]{0,19})$/.test(x)
 const currency=(x:Record<string,unknown>)=>typeof x.currencyCode==='string'&&/^[A-Z]{3}$/.test(x.currencyCode)&&typeof x.minorUnits==='number'&&Number.isInteger(x.minorUnits)&&x.minorUnits>=0&&x.minorUnits<=9
 const balance=v.balance
 if(balance.status==='DENIED'||balance.status==='UNAVAILABLE')return v.movements.length===0&&!v.more
 if(balance.status!=='READY'||!Array.isArray(balance.value)||!balance.value.every(x=>isPaymentObject(x)&&currency(x)&&signed(x.amountMinor)))return false
 return v.movements.every(x=>isPaymentObject(x)&&isPaymentId(x.id)&&typeof x.code==='string'&&typeof x.source==='string'&&typeof x.date==='string'&&Number.isFinite(Date.parse(x.date))&&currency(x)&&unsigned(x.inMinor)&&unsigned(x.outMinor)&&(x.invoiceCode===undefined||x.invoiceCode===null||typeof x.invoiceCode==='string')&&(x.movementKind===undefined||isPaymentMovementKind(x.movementKind)))
}
