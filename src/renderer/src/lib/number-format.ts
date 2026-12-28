import { useEffect, useState } from 'react'
import { isCurrencyCode, isCurrencyMinorUnits } from '../../../shared/contracts/money'
import { PRICING_METHODS } from '../../../shared/contracts/pricing'
import { isCurrencyReference } from '../../../shared/contracts/currency-reference'
import { SALES_ORDER_METHODS } from '../../../shared/contracts/sales/sales-orders'
import { isSalesResourceResult, type SalesResourceRequest } from '../../../shared/contracts/sales/sales-order-options'

/** Display only: never pass grouped numbers to a parser or an RPC. */
export function formatDisplayScaled(raw: string | null | undefined, scale: number, minFraction = 0): string {
  if (typeof raw !== 'string' || !/^-?(?:0|[1-9][0-9]{0,79})$/.test(raw) ||
    !Number.isInteger(scale) || scale < 0 || scale > 18 ||
    !Number.isInteger(minFraction) || minFraction < 0 || minFraction > scale) return '—'
  const negative = raw.startsWith('-') && raw !== '-0'
  const digits = (raw.startsWith('-') ? raw.slice(1) : raw).padStart(scale + 1, '0')
  const whole = (scale ? digits.slice(0, -scale) : digits).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const fraction = scale ? digits.slice(-scale).replace(/0+$/, '').padEnd(minFraction, '0') : ''
  return (negative ? '-' : '') + whole + (fraction ? '.' + fraction : '')
}
export type CurrencyScales = Readonly<Partial<Record<string, number>>>
type Scope = {readonly legalEntityId:string;readonly branchId:string}
const inflight = new Map<string, Promise<number | undefined>>()
function loadScale(identityKey:string, scope:Scope, code:string):Promise<number | undefined> {
  const key = JSON.stringify([identityKey,scope.legalEntityId,scope.branchId,code])
  const pending = inflight.get(key)
  if (pending) return pending
  const read = async ():Promise<number|undefined> => {
    try {
      const row = await window.api.rpc.invoke<unknown>(PRICING_METHODS.CURRENCIES_GET,{currencyCode:code})
      if (isCurrencyReference(row) && row.code===code && isCurrencyMinorUnits(row.minorUnits)) return row.minorUnits
    } catch { /* A sales-only role may not have pricing.view. */ }
    try {
      const request:SalesResourceRequest={legalEntityId:scope.legalEntityId,branchId:scope.branchId,kind:'CURRENCY',page:1,pageSize:1,search:'',selectedCode:code}
      const row=await window.api.rpc.invoke<unknown>(SALES_ORDER_METHODS.OPTIONS,request)
      if(isSalesResourceResult(row,request,identityKey.split(':')[0])){
        const scale=row.items[0]?.minorUnits
        if(isCurrencyMinorUnits(scale)) return scale
      }
    } catch { /* Keep the original value explicitly marked as minor units. */ }
    return undefined
  }
  const promise=read().finally(()=>{inflight.delete(key)})
  inflight.set(key,promise)
  return promise
}
/** Session/scope keyed; no persistent currency cache and no guessed scale. */
export function useDocumentCurrencyScales(identityKey:string, scope:Scope, codes:readonly string[], revision=0):CurrencyScales {
  const codeKey=JSON.stringify([...new Set(codes.filter(isCurrencyCode))].sort())
  const key=JSON.stringify([identityKey,scope.legalEntityId,scope.branchId,codeKey,revision])
  const [state,setState]=useState<{key:string;scales:CurrencyScales}>({key:'',scales:{}})
  useEffect(()=>{
    let active=true
    const requested=JSON.parse(codeKey) as string[]
    if(requested.length===0) return
    const scoped={legalEntityId:scope.legalEntityId,branchId:scope.branchId}
    void Promise.all(requested.map(async code=>[code,await loadScale(identityKey,scoped,code)] as const)).then(rows=>{
      if(active) setState({key,scales:Object.fromEntries(rows)})
    })
    return ()=>{active=false}
  },[identityKey,scope.legalEntityId,scope.branchId,codeKey,key])
  return state.key===key?state.scales:{}
}
/** If metadata is unavailable, label raw minor units; never silently divide by 100. */
export function formatDocumentMoney(raw:string,code:string,scales:CurrencyScales,minorUnitLabel:string):string {
  const scale=scales[code]
  return isCurrencyMinorUnits(scale)
    ? `${formatDisplayScaled(raw,scale)} ${code}`
    : `${formatDisplayScaled(raw,0)} ${code} · ${minorUnitLabel}`
}
