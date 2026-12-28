// src\main\modules\accounting\accounting.journals.integrity.logic.ts
import { MAX_ACCOUNTING_MINOR } from '../../../shared/contracts/accounting/accounting-common'
import type { JournalIntegrityBlocker } from '../../../shared/contracts/accounting/journal-integrity'

interface InspectedJournalLine {
  readonly lineKey: string
  readonly lineNumber: number
  readonly ledgerAccountId: string
  readonly currencyCode: string
  readonly debitMinor: bigint
  readonly creditMinor: bigint
  readonly baseDebitMinor: bigint
  readonly baseCreditMinor: bigint
  readonly fxRateNumerator: bigint | null
  readonly fxRateDenominator: bigint | null
  readonly fxRateSource?:string|null
}

interface InspectedJournal {
  readonly status: string
  readonly sourceType?: string
  readonly postingPurpose?: string
  readonly baseCurrencyCode: string
  readonly lineCount: number
  readonly postedLineCount: number
  readonly baseDebitMinor: bigint
  readonly baseCreditMinor: bigint
  readonly postedAt: Date | null
  readonly postedById: string | null
  readonly postingHash: string | null
  readonly reversedAt: Date | null
  readonly reversedById: string | null
  readonly lines: readonly InspectedJournalLine[]
}

export interface JournalIntegrityTotals {
  readonly balanced: boolean
  readonly blockers: readonly JournalIntegrityBlocker[]
}

export function inspectJournalIntegrityTotals(
  journal: InspectedJournal
): JournalIntegrityTotals {
  const blockers: JournalIntegrityBlocker[] = []
  const lineKeys = new Set<string>()
  const lineNumbers = new Set<number>()
  let debit = 0n
  let credit = 0n

  if (
    !Number.isSafeInteger(journal.lineCount) ||
    journal.lineCount < 2 ||
    journal.lineCount > 10000 ||
    journal.lines.length !== journal.lineCount ||
    !Number.isSafeInteger(journal.postedLineCount) ||
    journal.postedLineCount < 0 ||
    journal.postedLineCount > journal.lineCount
  ) {
    blockers.push('JOURNAL_LINES_INVALID')
  }

  for (const line of journal.lines) {
    if (
      !line.lineKey ||
      lineKeys.has(line.lineKey) ||
      !Number.isSafeInteger(line.lineNumber) ||
      line.lineNumber < 1 ||
      line.lineNumber > journal.lineCount ||
      lineNumbers.has(line.lineNumber) ||
      !line.ledgerAccountId ||
      line.debitMinor < 0n ||
      line.creditMinor < 0n ||
      line.baseDebitMinor < 0n ||
      line.baseCreditMinor < 0n ||
      line.debitMinor > MAX_ACCOUNTING_MINOR ||
      line.creditMinor > MAX_ACCOUNTING_MINOR ||
      line.baseDebitMinor > MAX_ACCOUNTING_MINOR ||
      line.baseCreditMinor > MAX_ACCOUNTING_MINOR ||
      (line.debitMinor === 0n) === (line.creditMinor === 0n) ||
      (line.baseDebitMinor === 0n) === (line.baseCreditMinor === 0n)
    ) {
      blockers.push('JOURNAL_LINES_INVALID')
    }

    const purchaseForeign = (journal.sourceType==='PURCHASE_INVOICE'&&line.lineKey==='PAYABLE'&&line.fxRateSource==='PURCHASE_APPROVED_FX_V1') ||
      (journal.sourceType==='PURCHASE_RETURN'&&line.lineKey==='PAYABLE'&&line.fxRateSource==='PURCHASE_FX_CARRY_V1') ||
      (journal.sourceType==='PAYMENT'&&((line.lineKey==='PAYABLE'&&line.fxRateSource==='PURCHASE_FX_CARRY_V1')||(line.lineKey==='CASH'&&line.fxRateSource==='PURCHASE_FX_CARRY_V1'))) ||
      (journal.sourceType==='OTHER'&&journal.postingPurpose==='OWNER_CASH_CONTRIBUTION'&&line.lineKey==='CASH'&&line.fxRateSource==='PURCHASE_APPROVED_FX_V1')
    const foreignOpening = (purchaseForeign || ((journal.sourceType === 'PARTY_OPENING' && line.lineKey === 'PARTY_OPENING') || (journal.sourceType==='PAYMENT'&&line.fxRateSource==='PARTY_SETTLEMENT_CARRY_V1'&&(line.lineKey==='PARTY'||line.lineKey==='CASH')) || (journal.sourceType==='SALES_INVOICE'&&line.lineKey==='RECEIVABLE'&&line.fxRateSource==='SALES_APPROVED_FX_V1') || (journal.sourceType==='PAYMENT'&&((line.lineKey==='RECEIVABLE'&&line.fxRateSource==='SALES_FX_CARRY_V1')||(line.lineKey==='CASH'&&['SALES_FX_CARRY_V1','SALES_APPROVED_FX_V1'].includes(line.fxRateSource??'')))) || (journal.sourceType==='SALES_RETURN'&&line.lineKey==='RECEIVABLE'&&line.fxRateSource==='SALES_FX_CARRY_V1'))) &&
      line.currencyCode !== journal.baseCurrencyCode
    const n = line.fxRateNumerator, d = line.fxRateDenominator
    if (foreignOpening) {
      if (n === null || d === null || n <= 0n || d <= 0n ||
        (line.debitMinor * n + d / 2n) / d !== line.baseDebitMinor ||
        (line.creditMinor * n + d / 2n) / d !== line.baseCreditMinor)
        blockers.push('FOREIGN_CURRENCY_FX_UNVERIFIED')
    } else if (line.currencyCode !== journal.baseCurrencyCode || n !== null || d !== null ||
      line.debitMinor !== line.baseDebitMinor || line.creditMinor !== line.baseCreditMinor) {
      blockers.push('FOREIGN_CURRENCY_FX_UNVERIFIED')
    }

    lineKeys.add(line.lineKey)
    lineNumbers.add(line.lineNumber)
    debit += line.baseDebitMinor
    credit += line.baseCreditMinor
  }

  if (
    debit <= 0n ||
    credit <= 0n ||
    debit !== credit ||
    debit > MAX_ACCOUNTING_MINOR ||
    credit > MAX_ACCOUNTING_MINOR ||
    debit !== journal.baseDebitMinor ||
    credit !== journal.baseCreditMinor
  ) {
    blockers.push('JOURNAL_TOTALS_INVALID')
  }

  const posted = journal.status === 'POSTED' || journal.status === 'REVERSED'
  if (
    (posted && (
      journal.postedLineCount !== journal.lineCount ||
      journal.postedAt === null ||
      !journal.postedById ||
      !journal.postingHash
    )) ||
    (!posted && (
      journal.postedLineCount !== 0 ||
      journal.postedAt !== null ||
      journal.postedById !== null ||
      journal.postingHash !== null
    ))
  ) {
    blockers.push('JOURNAL_POSTING_EVIDENCE_CONFLICT')
  }

  if (
    journal.status === 'REVERSED' &&
    (journal.reversedAt === null || !journal.reversedById)
  ) {
    blockers.push('JOURNAL_REVERSAL_EVIDENCE_MISSING')
  }

  if (
    journal.status !== 'REVERSED' &&
    (journal.reversedAt !== null || journal.reversedById !== null)
  ) {
    blockers.push('JOURNAL_POSTING_EVIDENCE_CONFLICT')
  }

  const uniqueBlockers = [...new Set(blockers)]
  return {
    balanced: uniqueBlockers.length === 0,
    blockers: uniqueBlockers
  }
}
