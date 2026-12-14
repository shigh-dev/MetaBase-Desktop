// src/main/modules/connect/connect.datasets.ts
import type { ConnectDataset } from '../../../shared/contracts/connect/connect.datasets'
import { catalogDatasets } from './connect.read.catalog'
import { pricingDatasets } from './connect.read.pricing'
import { partiesDatasets } from './connect.read.parties'
import { salesDatasets } from './connect.read.sales'
import { purchasingDatasets } from './connect.read.purchasing'
import { inventoryDatasets } from './connect.read.inventory'
import { paymentsDatasets } from './connect.read.payments'
import { accountingDatasets } from './connect.read.accounting'
import { organizationDatasets } from './connect.read.organization'
export interface ConnectDatasetSpec { readonly table:ConnectDataset;readonly scope:'tenant'|'optional'|'self'|'global';readonly columns:readonly string[] }
const specs:readonly ConnectDatasetSpec[]=[...catalogDatasets,...pricingDatasets,...partiesDatasets,...salesDatasets,...purchasingDatasets,...inventoryDatasets,...paymentsDatasets,...accountingDatasets,...organizationDatasets]
const lookup=new Map(specs.map(s=>[s.table,s]))
export function datasetSpec(table:ConnectDataset):ConnectDatasetSpec {const s=lookup.get(table);if(!s)throw new Error('CONNECT_DATASET_INVALID');return s}
export function datasetScope(s:ConnectDatasetSpec):string{return s.scope==='self'?'id=?':s.scope==='global'?'? IS NOT NULL':s.scope==='optional'?'(tenantId=? OR tenantId IS NULL)':'tenantId=?'}
