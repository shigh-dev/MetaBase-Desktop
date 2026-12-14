// src/main/modules/connect/connect.read.organization.ts
import type { ConnectDatasetSpec } from './connect.datasets'
export const organizationDatasets = [
  {table:'Tenant',scope:'self',columns:['id', 'code', 'name', 'status']},
  {table:'LegalEntity',scope:'tenant',columns:['id', 'code', 'name', 'legalName', 'countryCode', 'status']},
  {table:'Branch',scope:'tenant',columns:['id', 'legalEntityId', 'branchGroupId', 'code', 'name', 'timeZone', 'status']},
  {table:'BranchGroup',scope:'tenant',columns:['id', 'code', 'name', 'status']},
  {table:'Currency',scope:'global',columns:['id', 'code', 'name', 'symbol', 'minorUnits', 'status']},
  {table:'FiscalYear',scope:'tenant',columns:['id', 'legalEntityId', 'code', 'name', 'status', 'startsAt', 'endsAt']},
] as const satisfies readonly ConnectDatasetSpec[]
