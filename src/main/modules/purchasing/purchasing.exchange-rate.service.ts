import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { PurchaseStageFault } from './purchasing.policies'
import { MAX_ACCOUNTING_MINOR as MAX } from '../../../shared/contracts/accounting/accounting-common'
import { readSalesFx, convertSalesMinor, ratio, ledgerSupportsCurrency } from '../sales/sales.exchange-rate.service'
import type { SalesFx } from '../sales/sales.exchange-rate.service'

export const PURCHASE_FX_SOURCE = 'PURCHASE_APPROVED_FX_V1'
export const PURCHASE_CARRY_SOURCE = 'PURCHASE_FX_CARRY_V1'
export type PurchaseFx = SalesFx
type Scope = {tenantId:string;legalEntityId:string}
type Tx = Prisma.TransactionClient
type Line = {currencyCode:string;fxRateNumerator:bigint|null;fxRateDenominator:bigint|null;fxRateSource:string|null;fxRateReference:string|null;fxRateEffectiveAt:Date|null}
export { ledgerSupportsCurrency }
const fail = ():never => { throw new RpcFault('CONFLICT') }
export async function readPurchaseFx(tx:Tx, scope:Scope, code:string, at:Date):Promise<PurchaseFx> {
  try {return await readSalesFx(tx,scope,code,at)}
  catch(error){if(error instanceof RpcFault && ['SALES_CURRENCY_UNSUPPORTED','SALES_FX_RATE_REQUIRED'].includes(error.code))throw new PurchaseStageFault('SETUP_REQUIRED',error.code==='SALES_FX_RATE_REQUIRED'?'PURCHASE_FX_RATE_REQUIRED':'PURCHASE_CURRENCY_UNSUPPORTED');throw error}
}
export function convertPurchaseMinor(amount:bigint,fx:PurchaseFx):bigint {
  if(amount<0n||fx.numerator<=0n||fx.denominator<=0n)return fail()
  const value=convertSalesMinor(amount,fx)
  if(value>MAX)return fail()
  return value
}
export function purchaseFxFields(fx:PurchaseFx, source=PURCHASE_FX_SOURCE) {
  return fx.reference===null?{}:{fxRateNumerator:fx.numerator,fxRateDenominator:fx.denominator,fxRateSource:source,fxRateReference:fx.reference,fxRateEffectiveAt:fx.effectiveAt}
}
export function journalPurchaseFx(line:Line,baseCurrencyCode:string):PurchaseFx|null {
  if(line.currencyCode===baseCurrencyCode)return line.fxRateNumerator===null&&line.fxRateDenominator===null&&line.fxRateReference===null&&line.fxRateSource===null&&line.fxRateEffectiveAt===null
    ?{baseCurrencyCode,numerator:1n,denominator:1n,reference:null,effectiveAt:null}:null
  if(!line.fxRateNumerator||line.fxRateNumerator<=0n||!line.fxRateDenominator||line.fxRateDenominator<=0n||!line.fxRateReference||!line.fxRateEffectiveAt||
    ![PURCHASE_FX_SOURCE,PURCHASE_CARRY_SOURCE].includes(line.fxRateSource??''))return null
  return {baseCurrencyCode,numerator:line.fxRateNumerator,denominator:line.fxRateDenominator,reference:line.fxRateReference,effectiveAt:line.fxRateEffectiveAt}
}
export function purchaseFxProof(line:Line){
  return [line.fxRateNumerator?.toString(),line.fxRateDenominator?.toString(),line.fxRateSource,line.fxRateReference,line.fxRateEffectiveAt?.toISOString()]
}
export function samePurchaseFx(a:PurchaseFx,b:PurchaseFx):boolean {
  return a.baseCurrencyCode===b.baseCurrencyCode&&a.numerator===b.numerator&&a.denominator===b.denominator&&a.reference===b.reference&&a.effectiveAt?.getTime()===b.effectiveAt?.getTime()
}
export function carryingPurchaseFx(fx:PurchaseFx,baseAmount:bigint,amount:bigint):PurchaseFx {
  if(amount<=0n||baseAmount<=0n)return fail()
  return fx.reference?{...fx,...ratio(baseAmount,amount)}:fx
}
/** Allocate rounding at the cumulative amount, so components always sum to the converted total. */
export function splitPurchaseBase(net:bigint,tax:bigint,labor:bigint,fx:PurchaseFx) {
  const inventory=convertPurchaseMinor(net,fx), withTax=convertPurchaseMinor(net+tax,fx),total=convertPurchaseMinor(net+tax+labor,fx)
  const baseTax=withTax-inventory,baseLabor=total-withTax
  if(inventory<=0n||total<=0n||tax>0n&&baseTax<=0n||labor>0n&&baseLabor<=0n)return fail()
  return {inventory,tax:baseTax,labor:baseLabor,total}
}
/** Deterministic per-invoice distribution; replays use the posted rate, never today's rate. */
export function purchaseLineBaseCost<T extends {id:string;lineNumber:number;lineTotalMinor:bigint;taxMinor:bigint}>(lines:readonly T[],lineId:string,fx:PurchaseFx):bigint {
  let total=0n
  for(const line of [...lines].sort((a,b)=>a.lineNumber-b.lineNumber||a.id.localeCompare(b.id))){
    const native=line.lineTotalMinor-line.taxMinor
    if(native<0n)return fail()
    const before=convertPurchaseMinor(total,fx)
    total+=native
    if(line.id===lineId)return convertPurchaseMinor(total,fx)-before
  }
  return fail()
}
