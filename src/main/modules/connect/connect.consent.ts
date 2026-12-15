// src/main/modules/connect/connect.consent.ts
import { createHash } from 'node:crypto'
import { CONNECT_CONSENT_POLICY } from '../../../shared/contracts/connect/connect.consent'
import { CONNECT_DATASETS,type ConnectDataset } from '../../../shared/contracts/connect/connect.datasets'
import type { TrustedPeerView } from '../../../shared/contracts/connect/connect.transport'
import { datasetSpec } from './connect.datasets'

// Freeze the effective projection for this process. Future columns, tables or scope
// changes must introduce a new reviewed policy and explicit consent.
const projection=CONNECT_DATASETS.map(table=>{const spec=datasetSpec(table);return [table,spec.scope,[...spec.columns]]})
const digest=createHash('sha256').update(JSON.stringify(projection)).digest('hex')
const reviewed=CONNECT_CONSENT_POLICY===`business-read-v1:${digest}`
export function assertConsentPolicy(policy:unknown):void {
  if(!reviewed||policy!==CONNECT_CONSENT_POLICY)throw new Error('CONNECT_ACCESS_DENIED')
}
export function consentDatasets(peer:TrustedPeerView|undefined):ConnectDataset[] {
  if(!reviewed||peer?.role!=='branch'||!peer.requestId||peer.consentPolicy!==CONNECT_CONSENT_POLICY)return []
  return [...CONNECT_DATASETS]
}
