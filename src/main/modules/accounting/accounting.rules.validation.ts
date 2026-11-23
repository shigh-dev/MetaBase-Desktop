// src\main\modules\accounting\accounting.rules.validation.ts
import type { PostingRuleCreateDraftRequest } from '../../../shared/contracts/accounting/posting-rules'
export function postingRuleDraftFingerprint(input: PostingRuleCreateDraftRequest): string {
  return JSON.stringify({ legalEntityId: input.legalEntityId,
    branchId: input.branchId ?? null, ruleSetKey: input.ruleSetKey,
    ruleCode: input.ruleCode, ruleVersion: input.ruleVersion, lineNumber: input.lineNumber,
    name: input.name.trim(), sourceType: input.sourceType, side: input.side,
    amountSource: input.amountSource, ledgerAccountId: input.ledgerAccountId,
    effectiveFrom: input.effectiveFrom, effectiveUntil: input.effectiveUntil ?? null })
}
export function postingRuleDraftReplayMatches(existing: {
  readonly legalEntityId: string; readonly branchId: string | null
  readonly ruleSetKey: string; readonly ruleCode: string
  readonly ruleVersion: number; readonly lineNumber: number; readonly name: string
  readonly sourceType: string; readonly side: string; readonly amountSource: string
  readonly ledgerAccountId: string | null; readonly effectiveFrom: Date
  readonly effectiveUntil: Date | null; readonly status: string
  readonly createdById: string | null; readonly originDeviceId: string | null
}, input: PostingRuleCreateDraftRequest, actorUserId: string, actorDeviceId: string): boolean {
  if (existing.status !== 'DRAFT' || existing.createdById !== actorUserId ||
      existing.originDeviceId !== actorDeviceId || existing.ledgerAccountId === null) return false
  return postingRuleDraftFingerprint({ legalEntityId: existing.legalEntityId,
    branchId: existing.branchId ?? undefined, ruleSetKey: existing.ruleSetKey,
    ruleCode: existing.ruleCode, ruleVersion: existing.ruleVersion,
    lineNumber: existing.lineNumber, name: existing.name,
    sourceType: existing.sourceType as PostingRuleCreateDraftRequest['sourceType'],
    side: existing.side as PostingRuleCreateDraftRequest['side'],
    amountSource: existing.amountSource as PostingRuleCreateDraftRequest['amountSource'],
    ledgerAccountId: existing.ledgerAccountId,
    effectiveFrom: existing.effectiveFrom.toISOString(),
    effectiveUntil: existing.effectiveUntil?.toISOString()
  }) === postingRuleDraftFingerprint(input)
}
