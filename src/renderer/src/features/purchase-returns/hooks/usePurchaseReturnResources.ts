// src\renderer\src\features\purchase-returns\hooks\usePurchaseReturnResources.ts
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
import type { PurchaseReturnCreditReadinessRequest, PurchaseReturnCreditReadinessResult } from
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
  integrity: (request: PurchaseReturnIntegrityRequest): Promise<PurchaseReturnIntegrityResult> =>
    call(PURCHASE_RETURN_INTEGRITY_METHODS.CHECK, request)
} as const
