import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import { isPriceSheetPrintRequest, type PriceSheetPrintRequest } from '../../../shared/contracts/pricing/product-price-sheet'
import type { PrintSource } from '../../../shared/contracts/printing/printing'
import type { PrintProvider } from '../printing/printing.providers'
import type { PrintLocale } from '../../../shared/contracts/printing/printing-template'
import { authorizeSheet, pricingSheetService } from './pricing.sheet.service'
import { priceSheetDocument } from './pricing.sheet.print-template'
function input(source:PrintSource,locale:PrintLocale):PriceSheetPrintRequest{
  const f=source.filters
  if(!f||Object.keys(f).some(k=>!['saleListId','purchaseListId','search','category'].includes(k)))throw new RpcFault('INVALID_PAYLOAD')
  const q={saleListId:f.saleListId,purchaseListId:f.purchaseListId,search:f.search,category:f.category,legalEntityId:source.legalEntityId,branchId:source.branchId,locale}
  if(source.documentId!==undefined||!isPriceSheetPrintRequest(q))throw new RpcFault('INVALID_PAYLOAD')
  return q
}
export const priceSheetPrintProvider:PrintProvider={type:'pricing.sheet',
  async authorize(ctx,source){const q=input(source,'fa');await authorizeSheet(ctx,q,q.purchaseListId!==null)},
  async load(ctx,source,settings){
    const q=input(source,settings.locale),result=await pricingSheetService.printSnapshot(ctx,q)
    if(result.status!=='READY')throw new RpcFault(result.status==='LIMIT'?'UNAVAILABLE':'INVALID_REQUEST')
    return priceSheetDocument(result.snapshot,settings.locale)
  }
}
// Compatibility entry point: now creates a preview, never sends directly to a printer.
export async function printPriceSheet(ctx:RpcContext,q:PriceSheetPrintRequest){
  const {printingService}=await import('../printing/printing.service')
  const {DEFAULT_PRINT_SETTINGS}=await import('../../../shared/contracts/printing/printing-template')
  return printingService.preview(ctx,{source:{documentType:'pricing.sheet',legalEntityId:q.legalEntityId,branchId:q.branchId,filters:{saleListId:q.saleListId,purchaseListId:q.purchaseListId,search:q.search,category:q.category}},settings:{...DEFAULT_PRINT_SETTINGS,locale:q.locale,direction:q.locale==='en'?'ltr':'rtl'}})
}
