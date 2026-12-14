// src/main/modules/connect/connect.read.accounting.ts
import type { ConnectDatasetSpec } from './connect.datasets'
export const accountingDatasets = [
  {table:'LedgerAccount',scope:'tenant',columns:['id', 'legalEntityId', 'parentLedgerAccountId', 'currencyCode', 'code', 'name', 'status', 'isPostable', 'isControlAccount']},
  {table:'AccountingPeriod',scope:'tenant',columns:['id', 'legalEntityId', 'fiscalYearId', 'baseCurrencyCode', 'periodCode', 'name', 'status', 'startsAt', 'endsAt']},
  {table:'JournalEntry',scope:'tenant',columns:['id', 'legalEntityId', 'branchId', 'accountingPeriodId', 'baseCurrencyCode', 'documentNumber', 'status', 'postingPurpose', 'accountingDate', 'effectiveAt', 'baseDebitMinor', 'baseCreditMinor', 'lineCount', 'postedAt']},
  {table:'JournalLine',scope:'tenant',columns:['id', 'legalEntityId', 'journalEntryId', 'ledgerAccountId', 'partyAccountId', 'currencyCode', 'lineNumber', 'debitMinor', 'creditMinor', 'baseDebitMinor', 'baseCreditMinor', 'fxRateNumerator', 'fxRateDenominator', 'accountCodeSnapshot', 'accountNameSnapshot', 'partyNameSnapshot']},
  {table:'ExpenseCategory',scope:'tenant',columns:['id', 'code', 'name', 'status']},
  {table:'Expense',scope:'tenant',columns:['id', 'branchId', 'documentNumber', 'status', 'expenseDate']},
  {table:'ExpenseLine',scope:'tenant',columns:['id', 'expenseId', 'currencyCode', 'lineNumber', 'status', 'grossAmountMinor', 'taxAmountMinor', 'lineTotalMinor']},
] as const satisfies readonly ConnectDatasetSpec[]
