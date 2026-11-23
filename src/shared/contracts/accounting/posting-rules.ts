// src\shared\contracts\accounting\posting-rules.ts
import { accountingObject, accountingKeys, accountingId, accountingCode, accountingText,
  accountingPage, accountingScope, accountingVersion, accountingIso } from './accounting-common'
import type { AccountingPage, AccountingPageResult, AccountingScope } from './accounting-common'

export const ACCOUNTING_RULE_METHODS = {
  LIST_DRAFTS: 'accounting.rules.list-drafts',
  GET_DRAFT: 'accounting.rules.get-draft',
  CREATE_DRAFT: 'accounting.rules.create-draft'
} as const

export const RULE_SOURCE_TYPES = [
  'SALES_INVOICE', 'SALES_RETURN', 'PURCHASE_INVOICE', 'PURCHASE_RETURN',
  'PAYMENT', 'REFUND'
] as const
export type RuleSourceType = typeof RULE_SOURCE_TYPES[number]
export type RuleAmountSource = 'TOTAL_AMOUNT' | 'PAYMENT_AMOUNT' | 'REFUND_AMOUNT'
export type RuleSide = 'DEBIT' | 'CREDIT'
export interface PostingRuleListRequest extends AccountingPage {}
export interface PostingRuleGetRequest extends AccountingScope { readonly ruleId: string }
export interface PostingRuleCreateDraftRequest extends AccountingScope {
  readonly branchId?: string
  readonly ruleSetKey: string
  readonly ruleCode: string
  readonly ruleVersion: number
  readonly lineNumber: number
  readonly name: string
  readonly sourceType: RuleSourceType
  readonly side: RuleSide
  readonly amountSource: RuleAmountSource
  readonly ledgerAccountId: string
  readonly effectiveFrom: string
  readonly effectiveUntil?: string
}
export interface PostingRuleDraftRecord {
  readonly id: string
  readonly legalEntityId: string
  readonly branchId: string | null
  readonly ruleSetKey: string
  readonly ruleCode: string
  readonly ruleVersion: number
  readonly lineNumber: number
  readonly name: string
  readonly sourceType: RuleSourceType
  readonly side: RuleSide
  readonly amountSource: RuleAmountSource
  readonly ledgerAccountId: string
  readonly status: 'DRAFT'
  readonly version: number
  readonly effectiveFrom: string
  readonly effectiveUntil: string | null
  readonly createdAt: string
}
export type PostingRuleListResult = AccountingPageResult<PostingRuleDraftRecord>
export function isPostingRuleListRequest(v: unknown): v is PostingRuleListRequest {
  return accountingObject(v) && accountingKeys(v, ['legalEntityId','page','pageSize']) && accountingPage(v)
}
export function isPostingRuleGetRequest(v: unknown): v is PostingRuleGetRequest {
  return accountingObject(v) && accountingKeys(v, ['legalEntityId','ruleId']) &&
    accountingScope(v) && accountingId(v.ruleId)
}
export function isPostingRuleCreateDraftRequest(v: unknown): v is PostingRuleCreateDraftRequest {
  if (!accountingObject(v) || !accountingKeys(v,
    ['legalEntityId','ruleSetKey','ruleCode','ruleVersion','lineNumber',
      'name','sourceType','side','amountSource','ledgerAccountId','effectiveFrom'],
    ['branchId','effectiveUntil'])) return false
  if (!accountingScope(v) || (v.branchId !== undefined && !accountingId(v.branchId)) ||
      !accountingCode(v.ruleSetKey) || !accountingCode(v.ruleCode) ||
      !accountingText(v.name, 3, 100) || !accountingVersion(v.ruleVersion) ||
      v.ruleVersion > 10000 || typeof v.lineNumber !== 'number' ||
      !Number.isInteger(v.lineNumber) || v.lineNumber < 1 || v.lineNumber > 100 ||
      !RULE_SOURCE_TYPES.some(t => t === v.sourceType) ||
      (v.side !== 'DEBIT' && v.side !== 'CREDIT') ||
      !accountingId(v.ledgerAccountId) || !accountingIso(v.effectiveFrom) ||
      (v.effectiveUntil !== undefined &&
        (!accountingIso(v.effectiveUntil) || v.effectiveUntil <= v.effectiveFrom))) return false
  if (v.sourceType === 'PAYMENT') return v.amountSource === 'PAYMENT_AMOUNT'
  if (v.sourceType === 'REFUND') return v.amountSource === 'REFUND_AMOUNT'
  return v.amountSource === 'TOTAL_AMOUNT'
}
