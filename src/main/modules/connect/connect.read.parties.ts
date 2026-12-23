// src/main/modules/connect/connect.read.parties.ts
import type { ConnectDatasetSpec } from './connect.datasets'
export const partiesDatasets = [
  {table:'Party',scope:'tenant',columns:['id', 'code', 'displayName', 'legalName', 'status', 'preferredCurrencyCode', 'createdAt', 'updatedAt']},
  {table:'PartyAccount',scope:'tenant',columns:['id', 'legalEntityId', 'partyId', 'currencyCode', 'ledgerAccountId', 'accountCode', 'accountType', 'status', 'name', 'openingBalanceMinor', 'openingBalanceDate']},
  {table:'PartyOpening',scope:'tenant',columns:['id','legalEntityId','branchId','partyId','partyAccountId','accountType','currencyCode','amountMinor','baseCurrencyCode','baseAmountMinor','documentCode','journalEntryId','reversesOpeningId','postedAt']},
  {table:'PartyRole',scope:'tenant',columns:['id', 'partyId', 'roleType', 'status']},
] as const satisfies readonly ConnectDatasetSpec[]
