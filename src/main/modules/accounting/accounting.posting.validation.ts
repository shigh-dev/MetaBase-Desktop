// src\main\modules\accounting\accounting.posting.validation.ts
import { MAX_ACCOUNTING_MINOR } from '../../../shared/contracts/accounting/accounting-common'
import type { JournalPostingBlocker } from '../../../shared/contracts/accounting/journal-posting-readiness'

export interface PostingLineInput {
  readonly lineKey: string
  readonly lineNumber: number
  readonly ledgerAccountId: string
  readonly currencyCode: string
  readonly debitMinor: bigint
  readonly creditMinor: bigint
  readonly baseDebitMinor: bigint
  readonly baseCreditMinor: bigint
}

export interface PostingTotalsInput {
  readonly lineCount: number
  readonly postedLineCount: number
  readonly baseDebitMinor: bigint
  readonly baseCreditMinor: bigint
  readonly baseCurrencyCode: string
  readonly lines: readonly PostingLineInput[]
}

export function validatePostingTotals(input: PostingTotalsInput): readonly JournalPostingBlocker[] {
  const blockers: JournalPostingBlocker[] = []
  let debit = 0n
  let credit = 0n
  const keys = new Set<string>()
  const numbers = new Set<number>()
  if (input.lines.length < 2 || input.lines.length > 100 ||
      input.lineCount !== input.lines.length || input.postedLineCount !== 0)
    blockers.push('JOURNAL_LINES_INVALID')
  for (const line of input.lines) {
    if (!line.lineKey || keys.has(line.lineKey) || numbers.has(line.lineNumber) ||
        !Number.isSafeInteger(line.lineNumber) || line.lineNumber < 1 ||
        !line.ledgerAccountId || line.currencyCode !== input.baseCurrencyCode ||
        line.debitMinor < 0n || line.creditMinor < 0n ||
        line.debitMinor > MAX_ACCOUNTING_MINOR || line.creditMinor > MAX_ACCOUNTING_MINOR ||
        line.baseDebitMinor !== line.debitMinor || line.baseCreditMinor !== line.creditMinor ||
        ((line.debitMinor === 0n) === (line.creditMinor === 0n))) {
      blockers.push('JOURNAL_LINES_INVALID')
    }
    keys.add(line.lineKey)
    numbers.add(line.lineNumber)
    debit += line.baseDebitMinor
    credit += line.baseCreditMinor
  }
  if (debit <= 0n || credit <= 0n || debit !== credit ||
      debit > MAX_ACCOUNTING_MINOR || credit > MAX_ACCOUNTING_MINOR ||
      debit !== input.baseDebitMinor || credit !== input.baseCreditMinor)
    blockers.push('JOURNAL_TOTALS_INVALID')
  return [...new Set(blockers)]
}
