// src\shared\contracts\payments\payment-methods.ts
import { PAYMENT_METHOD_STATUSES, PAYMENT_METHOD_TYPES,
  isPaymentObject, paymentKeys, isPaymentScope, isPaymentPage,
  isPaymentCode, isPaymentText, isPaymentId, isPaymentVersion
} from './payment-common'
import type { PaymentBranchScope, PaymentPageRequest, PaymentPageResult,
  PaymentMethodStatus, PaymentMethodType } from './payment-common'
export const PAYMENT_METHOD_METHODS = {
  LIST: 'payments.methods.list', GET: 'payments.methods.get',
  CREATE: 'payments.methods.create', STATUS: 'payments.methods.status'
} as const
export interface PaymentMethodListRequest extends PaymentPageRequest {
  readonly status?: PaymentMethodStatus
}
export interface PaymentMethodIdRequest extends PaymentBranchScope {
  readonly methodId: string
}
export interface PaymentMethodCreateRequest extends PaymentBranchScope {
  readonly code: string
  readonly name: string
  readonly type: 'CASH' | 'BANK_TRANSFER' | 'BANK_DEPOSIT'
}
export interface PaymentMethodStatusRequest extends PaymentMethodIdRequest {
  readonly version: number
  readonly status: 'SUSPENDED' | 'ACTIVE' | 'DISABLED'
}
export interface PaymentMethodRecord {
  readonly id: string
  readonly code: string
  readonly name: string
  readonly type: PaymentMethodType
  readonly status: PaymentMethodStatus
  readonly allowReceipts: boolean
  readonly allowDisbursements: boolean
  readonly allowRefunds: boolean
  readonly requiresBankAccount: boolean
  readonly requiresClearance: boolean
  readonly isSystemProtected: boolean
  readonly version: number
  readonly createdAt: string
  readonly updatedAt: string
}
export type PaymentMethodListResult = PaymentPageResult<PaymentMethodRecord>
export const isPaymentMethodListRequest = (v: unknown): v is PaymentMethodListRequest =>
  isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId', 'page', 'pageSize'], ['status']) &&
  isPaymentPage(v) && (v.status === undefined || PAYMENT_METHOD_STATUSES.some(s => s === v.status))
export const isPaymentMethodIdRequest = (v: unknown): v is PaymentMethodIdRequest =>
  isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId', 'methodId']) &&
  isPaymentScope(v) && isPaymentId(v.methodId)
export const isPaymentMethodCreateRequest = (v: unknown): v is PaymentMethodCreateRequest =>
  isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId', 'code', 'name', 'type']) &&
  isPaymentScope(v) && isPaymentCode(v.code) && isPaymentText(v.name) &&
  PAYMENT_METHOD_TYPES.some(t => t === v.type) &&
  (v.type === 'CASH' || v.type === 'BANK_TRANSFER' || v.type === 'BANK_DEPOSIT')
export const isPaymentMethodStatusRequest = (v: unknown): v is PaymentMethodStatusRequest =>
  isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId', 'methodId', 'version', 'status']) &&
  isPaymentScope(v) && isPaymentId(v.methodId) && isPaymentVersion(v.version) &&
  (v.status === 'ACTIVE' || v.status === 'SUSPENDED' || v.status === 'DISABLED')
