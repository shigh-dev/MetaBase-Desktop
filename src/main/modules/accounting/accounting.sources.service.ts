// src\main\modules\accounting\accounting.sources.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import { isAccountingSourceReadinessRequest } from
  '../../../shared/contracts/accounting/accounting-source-readiness'
import type { AccountingSourceReadinessRequest, AccountingSourceReadinessResult,
  AccountingSourceBlocker, AccountingSourceType } from
  '../../../shared/contracts/accounting/accounting-source-readiness'
import { MAX_ACCOUNTING_MINOR } from '../../../shared/contracts/accounting/accounting-common'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS, requireAccountingDevice } from './accounting.access'
import { readAccountingSource } from './accounting.sources.eligibility'

import { authorizePartyOpening } from './accounting.party-opening.setup'

const SOURCE_VIEW_PERMISSIONS: Record<AccountingSourceType, string> = {
  SALES_INVOICE: 'sales.invoices.view', SALES_RETURN: 'sales-returns.drafts.view',
  PURCHASE_INVOICE: 'purchasing.invoices.view', PURCHASE_RETURN: 'purchase-returns.returns.view',
  PAYMENT: 'payments.integrity.view', REFUND: 'payments.integrity.view', PARTY_OPENING: 'parties.sensitive.view'
}

export const accountingSourcesService = {
  async inspect(ctx: RpcContext,
    input: AccountingSourceReadinessRequest): Promise<AccountingSourceReadinessResult> {
    if (!isAccountingSourceReadinessRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.INTEGRITY_VIEW,
      input.legalEntityId)
    if(input.sourceType==='PARTY_OPENING') await authorizePartyOpening(ctx,input,false)
    else await authorizeFeatureOperation(ctx, SOURCE_VIEW_PERMISSIONS[input.sourceType], {
      scope: 'BRANCH', legalEntityId: input.legalEntityId, branchId: input.branchId
    })
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await requireAccountingDevice(tx, actor, input.legalEntityId, input.branchId)
      const scope = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId }
      const evidence = await readAccountingSource(tx, scope, input.sourceType,
        input.sourceDocumentId)
      const blockers: AccountingSourceBlocker[] = [
        'SOURCE_AUDIT_CHAIN_UNVERIFIED', 'SOURCE_LIFECYCLE_NOT_VERIFIED',
        'POSTING_RULE_EXECUTION_NOT_IMPLEMENTED', 'ACCOUNTING_PERIOD_UNSELECTED'
      ]
      if (!evidence) blockers.push('SOURCE_NOT_FOUND')
      else {
        if (evidence.status !== 'POSTED') blockers.push('SOURCE_NOT_POSTED')
        if (evidence.status === 'POSTED' && (!evidence.postedAt || !evidence.postedById))
          blockers.push('SOURCE_POSTING_EVIDENCE_MISSING')
        if (evidence.status !== 'POSTED' && (evidence.postedAt || evidence.postedById))
          blockers.push('SOURCE_POSTING_EVIDENCE_MISSING')
        if (evidence.requiresApproval) blockers.push('SOURCE_APPROVAL_UNVERIFIED')
        if (input.sourceType === 'SALES_INVOICE' || input.sourceType === 'PURCHASE_INVOICE' ||
            input.sourceType === 'SALES_RETURN' || input.sourceType === 'PURCHASE_RETURN')
          blockers.push('SOURCE_TAX_AND_TOTALS_UNVERIFIED')
        if (evidence.amountMinor !== undefined &&
            (evidence.amountMinor <= 0n || evidence.amountMinor > MAX_ACCOUNTING_MINOR))
          blockers.push('SOURCE_AMOUNT_INVALID')
        if (input.sourceType === 'PAYMENT' &&
            evidence.settlementStatus !== 'CLEARED' &&
            evidence.settlementStatus !== 'NOT_REQUIRED')
          blockers.push('PAYMENT_SETTLEMENT_UNVERIFIED')
      }
      const now = new Date()
      const [audit, journals, activeRules] = await Promise.all([
        tx.auditEvent.findFirst({ where: { tenantId: actor.tenantId,
          legalEntityId: input.legalEntityId, branchId: input.branchId,
          resourceType: input.sourceType, resourceId: input.sourceDocumentId
        }, select: { id: true } }),
        tx.journalEntry.findMany({ where: { ...scope, sourceType: input.sourceType,
          sourceDocumentId: input.sourceDocumentId, postingPurpose: 'PRIMARY'
        }, select: { id: true, status: true, postedAt: true,
          postedById: true, postingHash: true }, take: 1001 }),
        tx.postingRule.count({ where: { tenantId: actor.tenantId,
          legalEntityId: input.legalEntityId, sourceType: input.sourceType,
          status: 'ACTIVE', postingPurpose: 'PRIMARY',
          effectiveFrom: { lte: now },
          OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: now } }],
          AND: [{ OR: [{ branchId: null }, { branchId: input.branchId }] }]
        } })
      ])
      if (!audit) blockers.push('SOURCE_AUDIT_NOT_FOUND')
      if (journals.length > 1000) blockers.push('JOURNAL_DRAFT_CONFLICT')
      const postedJournals = journals.filter(j => j.status === 'POSTED')
      if (postedJournals.length > 0) blockers.push('POSTED_JOURNAL_ALREADY_EXISTS')
      if (journals.some(j => j.status !== 'POSTED')) blockers.push('JOURNAL_DRAFT_CONFLICT')
      if (activeRules === 0) blockers.push('POSTING_RULE_SET_NOT_ACTIVE')
      if(input.sourceType==='PARTY_OPENING'&&evidence){
        // Dedicated posting pipeline verified immutable source and its journal; no generic posting rule.
        return {sourceType:input.sourceType,sourceDocumentId:input.sourceDocumentId,sourceStatus:evidence.status,sourceVersion:evidence.version,sourceStructurallyPosted:true,sourceAuditEventFound:true,journalCount:journals.length,postedJournalCount:postedJournals.length,activePostingRuleCount:activeRules,canPostNow:false,journalCreated:false,auditChainVerified:false,blockers:['SOURCE_AUDIT_CHAIN_UNVERIFIED','POSTED_JOURNAL_ALREADY_EXISTS',...(journals.length!==1||postedJournals.length!==1?['JOURNAL_DRAFT_CONFLICT' as const]:[])]}
      }
      return { sourceType: input.sourceType, sourceDocumentId: input.sourceDocumentId,
        sourceStatus: evidence?.status ?? null, sourceVersion: evidence?.version ?? null,
        sourceStructurallyPosted: Boolean(evidence && evidence.status === 'POSTED' &&
          evidence.postedAt && evidence.postedById),
        sourceAuditEventFound: Boolean(audit), journalCount: journals.length,
        postedJournalCount: postedJournals.length, activePostingRuleCount: activeRules,
        canPostNow: false, journalCreated: false, auditChainVerified: false,
        blockers: [...new Set(blockers)] }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  }
}
