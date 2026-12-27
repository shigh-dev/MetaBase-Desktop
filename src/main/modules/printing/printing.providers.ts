import type { RpcContext } from '../../platform/ipc/rpc-router'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { PrintSource } from '../../../shared/contracts/printing/printing'
import type { PrintDocument } from '../../../shared/contracts/printing/printing-document'
import type { PrintSettings } from '../../../shared/contracts/printing/printing-template'
import { priceSheetPrintProvider } from '../pricing/pricing.sheet.print'
import { debtReceiptPrintProvider } from '../payments/payments.receipt.print'
export interface PrintProvider {
  readonly type:string
  readonly authorize:(ctx:RpcContext,source:PrintSource)=>Promise<void>
  readonly load:(ctx:RpcContext,source:PrintSource,settings:PrintSettings)=>Promise<PrintDocument>
}
const discovered=import.meta.glob<PrintProvider>('../*/*.print-provider.ts',{eager:true,import:'default'})
let registry:ReadonlyMap<string,PrintProvider>|undefined
function providerRegistry():ReadonlyMap<string,PrintProvider> {
  if(!registry){
    const entries=new Map<string,PrintProvider>()
    for(const p of [priceSheetPrintProvider,debtReceiptPrintProvider,...Object.values(discovered)]){
      if(!p||typeof p.type!=='string'||!/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*){1,3}$/.test(p.type)||typeof p.authorize!=='function'||typeof p.load!=='function'||entries.has(p.type))throw new Error('INVALID_PRINT_PROVIDER')
      entries.set(p.type,p)
    }
    registry=entries
  }
  return registry
}
export function listPrintProviders():readonly string[]{return [...providerRegistry().keys()].sort()}
export function getPrintProvider(type:string):PrintProvider {
  const provider=providerRegistry().get(type)
  if(!provider)throw new RpcFault('INVALID_REQUEST')
  return provider
}
