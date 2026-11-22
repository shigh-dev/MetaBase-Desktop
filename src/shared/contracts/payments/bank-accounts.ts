// src\shared\contracts\payments\bank-accounts.ts
import { isPaymentObject, paymentKeys, isPaymentScope, isPaymentPage,
  isPaymentCode, isPaymentText, isPaymentCurrency, isPaymentId
} from './payment-common'
import type { PaymentBranchScope, PaymentPageRequest, PaymentPageResult } from './payment-common'
export const PAYMENT_BANK_METHODS = {
  LIST: 'payments.bank.list', GET: 'payments.bank.get', CREATE_DRAFT: 'payments.bank.create-draft'
} as const
export interface BankAccountListRequest extends PaymentPageRequest {}
export interface BankAccountIdRequest extends PaymentBranchScope {
  readonly bankAccountId: string
}
export interface BankAccountCreateDraftRequest extends PaymentBranchScope {
  readonly code: string
  readonly name: string
  readonly currencyCode: string
  readonly bankName: string
  readonly accountHolderName: string
}
export interface BankAccountSafeRecord extends PaymentBranchScope {
  readonly id: string
  readonly code: string
  readonly name: string
  readonly currencyCode: string
  readonly bankName: string
  readonly accountHolderName: string
  readonly status: 'DRAFT' | 'ACTIVE' | 'SUSPENDED' | 'CLOSED' | 'ARCHIVED'
  readonly type: 'CURRENT' | 'SAVINGS' | 'BUSINESS' | 'MOBILE_WALLET' | 'OTHER'
  readonly version: number
  readonly hasEncryptedAccountIdentifier: boolean
  readonly createdAt: string
  readonly updatedAt: string
}
export type BankAccountListResult = PaymentPageResult<BankAccountSafeRecord>
export const isBankAccountListRequest = (v: unknown): v is BankAccountListRequest =>
  isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId', 'page', 'pageSize']) &&
  isPaymentPage(v)
export const isBankAccountIdRequest = (v: unknown): v is BankAccountIdRequest =>
  isPaymentObject(v) && paymentKeys(v, ['legalEntityId', 'branchId', 'bankAccountId']) &&
  isPaymentScope(v) && isPaymentId(v.bankAccountId)
export const isBankAccountCreateDraftRequest = (v: unknown): v is BankAccountCreateDraftRequest =>
  isPaymentObject(v) && paymentKeys(v,
    ['legalEntityId', 'branchId', 'code', 'name', 'currencyCode', 'bankName', 'accountHolderName']) &&
  isPaymentScope(v) && isPaymentCode(v.code) && isPaymentText(v.name) &&
  isPaymentCurrency(v.currencyCode) && isPaymentText(v.bankName) &&
  isPaymentText(v.accountHolderName)
