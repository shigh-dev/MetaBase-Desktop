// src\main\modules\accounting\accounting.journals.validation.ts
import { RpcFault } from '../../platform/ipc/rpc-router'
import { MAX_ACCOUNTING_MINOR } from '../../../shared/contracts/accounting/accounting-common'
import type { JournalCreateDraftRequest } from '../../../shared/contracts/accounting/journal-drafts'
export interface ValidatedJournalTotals { readonly debit: bigint; readonly credit: bigint }
export function validateJournalAmounts(input: JournalCreateDraftRequest): ValidatedJournalTotals {
  let debit = 0n
  let credit = 0n
  for (const line of input.lines) {
    debit += BigInt(line.debitMinor)
    credit += BigInt(line.creditMinor)
    if (debit > MAX_ACCOUNTING_MINOR || credit > MAX_ACCOUNTING_MINOR)
      throw new RpcFault('INVALID_PAYLOAD')
  }
  if (debit === 0n || credit === 0n || debit !== credit)
    throw new RpcFault('INVALID_PAYLOAD')
  return { debit, credit }
}
