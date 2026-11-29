// src/renderer/src/features/purchase-returns/hooks/usePurchaseReturnResources.ts
import { useEffect, useState } from 'react'
import { purchasingErrorKey } from '../../purchasing/hooks/usePurchasingResources'
import { isPurchaseCurrency, isPurchaseNonnegativeInt64 } from '../../../../../shared/contracts/purchasing-validation'
import { PURCHASE_RETURN_DRAFT_METHODS } from '../../../../../shared/contracts/purchase-returns'
import { PURCHASE_RETURN_LIFECYCLE_METHODS } from '../../../../../shared/contracts/purchase-return-lifecycle-requests'
import { PURCHASE_RETURN_LINE_READINESS_METHODS } from '../../../../../shared/contracts/purchase-return-line-readiness'
import { PURCHASE_RETURN_POSTING_METHODS } from '../../../../../shared/contracts/purchase-return-posting'
import { PURCHASE_RETURN_CREDIT_METHODS } from '../../../../../shared/contracts/purchase-return-credit-readiness'
import { PURCHASE_RETURN_INTEGRITY_METHODS } from '../../../../../shared/contracts/purchase-return-integrity'
import type { CreatePurchaseReturnDraftRequest, ReplacePurchaseReturnDraftRequest,
  PurchaseReturnIdRequest, PurchaseReturnListRequest, PurchaseReturnListResult,
  PurchaseReturnRecord } from '../../../../../shared/contracts/purchase-returns'
import type { PurchaseReturnLifecycleRequest } from '../../../../../shared/contracts/purchase-return-lifecycle-requests'
import type { PurchaseReturnLineReadinessRequest, PurchaseReturnLineReadinessResult } from
  '../../../../../shared/contracts/purchase-return-line-readiness'
import type { PostPurchaseReturnRequest, PostPurchaseReturnResult } from
  '../../../../../shared/contracts/purchase-return-posting'
import type { PurchaseReturnCreditReadinessRequest, PurchaseReturnCreditReadinessResult, PostPurchaseReturnCreditRequest } from
  '../../../../../shared/contracts/purchase-return-credit-readiness'
import type { PurchaseReturnIntegrityRequest, PurchaseReturnIntegrityResult } from
  '../../../../../shared/contracts/purchase-return-integrity'

export { usePurchasingPage as usePurchaseReturnPage,
  usePurchasingRecord as usePurchaseReturnRecord,
  usePurchasingMutation as usePurchaseReturnMutation,
  purchasingErrorKey as purchaseReturnErrorKey,
  purchasingUiButton as purchaseReturnUiButton,
  purchasingUiControl as purchaseReturnUiControl,
  purchasingUiCard as purchaseReturnUiCard,
  formatPurchaseScaled as formatPurchaseReturnScaled } from
  '../../purchasing/hooks/usePurchasingResources'
export type { PurchasingBranchScope as PurchaseReturnScope } from
  '../../purchasing/hooks/usePurchasingResources'

function call<T>(method: string, request: unknown): Promise<T> {
  return window.api.rpc.invoke<T>(method, request)
}

export const purchaseReturnApi = {
  list: (request: PurchaseReturnListRequest): Promise<PurchaseReturnListResult> =>
    call(PURCHASE_RETURN_DRAFT_METHODS.LIST, request),
  get: (request: PurchaseReturnIdRequest): Promise<PurchaseReturnRecord | null> =>
    call(PURCHASE_RETURN_DRAFT_METHODS.GET, request),
  create: (request: CreatePurchaseReturnDraftRequest): Promise<PurchaseReturnRecord> =>
    call(PURCHASE_RETURN_DRAFT_METHODS.CREATE, request),
  replaceDraft: (request: ReplacePurchaseReturnDraftRequest): Promise<PurchaseReturnRecord> =>
    call(PURCHASE_RETURN_DRAFT_METHODS.REPLACE_DRAFT, request),
  transition: (request: PurchaseReturnLifecycleRequest): Promise<PurchaseReturnRecord> =>
    call(PURCHASE_RETURN_LIFECYCLE_METHODS.TRANSITION, request),
  lineReadiness: (request: PurchaseReturnLineReadinessRequest):
    Promise<PurchaseReturnLineReadinessResult> =>
    call(PURCHASE_RETURN_LINE_READINESS_METHODS.CHECK, request),
  post: (request: PostPurchaseReturnRequest): Promise<PostPurchaseReturnResult> =>
    call(PURCHASE_RETURN_POSTING_METHODS.POST, request),
  creditReadiness: (request: PurchaseReturnCreditReadinessRequest):
    Promise<PurchaseReturnCreditReadinessResult> =>
    call(PURCHASE_RETURN_CREDIT_METHODS.CHECK, request),
  postCredit: (request: PostPurchaseReturnCreditRequest): Promise<PurchaseReturnCreditReadinessResult> =>
    call(PURCHASE_RETURN_CREDIT_METHODS.POST, request),
  integrity: (request: PurchaseReturnIntegrityRequest): Promise<PurchaseReturnIntegrityResult> =>
    call(PURCHASE_RETURN_INTEGRITY_METHODS.CHECK, request)
} as const


export function usePurchaseReturnReportPage(identityKey:string,request:PurchaseReturnListRequest|null,revision=0){
  const [reload,setReload]=useState(0)
  const text=request?JSON.stringify(request):null,key=`${identityKey}:${text??'disabled'}:${revision}:${reload}`
  const [state,setState]=useState<{key:string;result:PurchaseReturnListResult|null;loading:boolean;error:string|null}>({key:'',result:null,loading:false,error:null})
  useEffect(()=>{
    if(!text)return
    let current=true
    const q=JSON.parse(text) as PurchaseReturnListRequest
    setState({key,result:null,loading:true,error:null})
    void purchaseReturnApi.list(q).then(value=>{
      if(!current)return
      if(!value||value.page!==q.page||value.pageSize!==q.pageSize||!Number.isSafeInteger(value.total)||value.total<0||!Array.isArray(value.items)||value.items.length>q.pageSize||!value.items.every(item=>item.legalEntityId===q.legalEntityId&&item.branchId===q.branchId)||!Array.isArray(value.postedTotals)||value.postedTotals.length>128||!value.postedTotals.every(t=>isPurchaseCurrency(t.currencyCode)&&[t.grossMinor,t.discountMinor,t.taxMinor,t.totalMinor].every(isPurchaseNonnegativeInt64)&&BigInt(t.grossMinor)-BigInt(t.discountMinor)+BigInt(t.taxMinor)===BigInt(t.totalMinor)))throw new Error('INVALID_RESPONSE')
      setState({key,result:value,loading:false,error:null})
    }).catch((e:unknown)=>{if(current)setState({key,result:null,loading:false,error:purchasingErrorKey(e)})})
    return()=>{current=false}
  },[key,text])
  const result=state.key===key?state.result:null
  return {items:result?.items??[],total:result?.total??0,postedTotals:result?.postedTotals??[],currencyMinorUnits:result?.currencyMinorUnits??{},loading:request!==null&&(state.key!==key||state.loading),error:state.key===key?state.error:null,refresh:()=>setReload(v=>v+1)}
}
