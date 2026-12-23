import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { MAX_ACCOUNTING_MINOR as MAX } from '../../../shared/contracts/accounting/accounting-common'
export const SALES_FX_SOURCE='SALES_APPROVED_FX_V1'
export const SALES_CARRY_SOURCE='SALES_FX_CARRY_V1'
export type SalesFx={baseCurrencyCode:string;numerator:bigint;denominator:bigint;reference:string|null;effectiveAt:Date|null}
type Tx=Prisma.TransactionClient
type Scope={tenantId:string;legalEntityId:string}
export function ratio(n:bigint,d:bigint):{numerator:bigint;denominator:bigint}{
  if(n<=0n||d<=0n)throw new RpcFault('SALES_CURRENCY_UNSUPPORTED')
  let a=n,b=d
  while(b){const r=a%b;a=b;b=r}
  n/=a;d/=a
  if(n>MAX||d>MAX)throw new RpcFault('SALES_CURRENCY_UNSUPPORTED')
  return {numerator:n,denominator:d}
}
export function convertSalesMinor(value:bigint,fx:Pick<SalesFx,'numerator'|'denominator'>):bigint{
  if(value<0n||fx.numerator<=0n||fx.denominator<=0n)throw new RpcFault('SALES_CURRENCY_UNSUPPORTED')
  const converted=(value*fx.numerator+fx.denominator/2n)/fx.denominator
  if(converted>MAX)throw new RpcFault('SALES_CURRENCY_UNSUPPORTED')
  return converted
}
export async function readSalesFx(tx:Tx,scope:Scope,currencyCode:string,at:Date):Promise<SalesFx>{
  const entityScope={tenantId:scope.tenantId,legalEntityId:scope.legalEntityId}
  const settings=await tx.legalEntitySettings.findFirst({where:entityScope,select:{functionalCurrencyCode:true}})
  if(!settings)throw new RpcFault('SALES_CURRENCY_UNSUPPORTED')
  const baseCurrencyCode=settings.functionalCurrencyCode
  const currencies=await tx.currency.findMany({where:{code:{in:[baseCurrencyCode,currencyCode]},status:'ACTIVE',minorUnits:{gte:0,lte:6}},select:{code:true,minorUnits:true}})
  const base=currencies.find(c=>c.code===baseCurrencyCode),source=currencies.find(c=>c.code===currencyCode)
  if(!base||!source)throw new RpcFault('SALES_CURRENCY_UNSUPPORTED')
  if(currencyCode===baseCurrencyCode)return {baseCurrencyCode,numerator:1n,denominator:1n,reference:null,effectiveAt:null}
  const rows=await tx.exchangeRate.findMany({where:{...entityScope,baseCurrencyCode:currencyCode,quoteCurrencyCode:baseCurrencyCode,
    sourceKey:'METABASE:OWNER_INVENTORY_FX_V1',sourceType:'MANUAL',status:'APPROVED',effectiveFrom:{lte:at},effectiveUntil:null,
    approvedAt:{lte:at},revokedAt:null,supersededAt:null},take:2})
  const row=rows[0]
  if(rows.length!==1||!row||!row.approvedAt)throw new RpcFault('SALES_FX_RATE_REQUIRED')
  const fraction=ratio(row.rateNumerator*10n**BigInt(base.minorUnits),row.rateDenominator*10n**BigInt(source.minorUnits))
  return {baseCurrencyCode,...fraction,reference:row.id,effectiveAt:row.effectiveFrom}
}
export function salesFxFields(fx:SalesFx,source=SALES_FX_SOURCE){
  return fx.reference===null?{}:{fxRateNumerator:fx.numerator,fxRateDenominator:fx.denominator,fxRateSource:source,fxRateReference:fx.reference,fxRateEffectiveAt:fx.effectiveAt}
}
type LineFx={fxRateNumerator:bigint|null;fxRateDenominator:bigint|null;fxRateSource:string|null;fxRateReference:string|null;fxRateEffectiveAt:Date|null;currencyCode:string}
export function journalSalesFx(line:LineFx,baseCurrencyCode:string):SalesFx|null{
  if(line.currencyCode===baseCurrencyCode)return line.fxRateNumerator===null&&line.fxRateDenominator===null&&line.fxRateReference===null&&line.fxRateSource===null?{baseCurrencyCode,numerator:1n,denominator:1n,reference:null,effectiveAt:null}:null
  if(!line.fxRateNumerator||line.fxRateNumerator<=0n||!line.fxRateDenominator||line.fxRateDenominator<=0n||
    !line.fxRateReference||!line.fxRateEffectiveAt||![SALES_FX_SOURCE,SALES_CARRY_SOURCE].includes(line.fxRateSource??''))return null
  return {baseCurrencyCode,numerator:line.fxRateNumerator,denominator:line.fxRateDenominator,reference:line.fxRateReference,effectiveAt:line.fxRateEffectiveAt}
}
export function salesFxProof(line:LineFx){
  return [line.fxRateNumerator?.toString(),line.fxRateDenominator?.toString(),line.fxRateSource,line.fxRateReference,line.fxRateEffectiveAt?.toISOString()]
}
export function ledgerSupportsCurrency(ledger:{currencyPolicy:string;currencyCode:string|null},currency:string,base:string):boolean{
  return ledger.currencyPolicy==='MULTI_CURRENCY'||ledger.currencyPolicy==='BASE_ONLY'&&currency===base||ledger.currencyPolicy==='SPECIFIC_CURRENCY'&&ledger.currencyCode===currency
}
