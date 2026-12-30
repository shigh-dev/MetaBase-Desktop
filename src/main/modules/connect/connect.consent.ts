// src/main/modules/connect/connect.consent.ts
import { createHash } from 'node:crypto'
import { CONNECT_CONSENT_POLICY } from '../../../shared/contracts/connect/connect.consent'
import { CONNECT_DATASETS,type ConnectDataset } from '../../../shared/contracts/connect/connect.datasets'
import type { TrustedPeerView } from '../../../shared/contracts/connect/connect.transport'
import { datasetSpec } from './connect.datasets'

let reviewed:boolean|undefined
function isReviewed():boolean{
  if(reviewed!==undefined)return reviewed
  try{
    const projection=CONNECT_DATASETS.map(table=>{const spec=datasetSpec(table);return [table,spec.scope,[...spec.columns]]})
    const digest=createHash('sha256').update(JSON.stringify(projection)).digest('hex')
    reviewed=CONNECT_CONSENT_POLICY===`business-read-v2:${digest}`
    if(!reviewed)console.warn('[MetaBase Connect]',{stage:'data-policy',code:'CONNECT_POLICY_MISMATCH',expected:CONNECT_CONSENT_POLICY,actual:`business-read-v2:${digest}`})
  }catch{reviewed=false;console.warn('[MetaBase Connect]',{stage:'data-policy',code:'CONNECT_POLICY_MISMATCH'})}
  return reviewed
}
export const isConsentPolicyReady=isReviewed
export function assertConsentPolicy(policy:unknown):void{
  if(!isReviewed()||policy!==CONNECT_CONSENT_POLICY)throw new Error('CONNECT_POLICY_MISMATCH')
}
export function consentDatasets(peer:TrustedPeerView|undefined):ConnectDataset[]{
  if(!peer?.role||!peer.requestId||peer.consentPolicy!==CONNECT_CONSENT_POLICY||!isReviewed())return []
  return [...CONNECT_DATASETS]
}
export function requireConsentDatasets(peer:TrustedPeerView|undefined):ConnectDataset[]{
  if(!peer?.role||!peer.requestId)throw new Error('CONNECT_RELATIONSHIP_INVALID')
  if(!isReviewed())throw new Error('CONNECT_POLICY_MISMATCH')
  if(peer.consentPolicy!==CONNECT_CONSENT_POLICY)throw new Error('CONNECT_CONSENT_REQUIRED')
  return [...CONNECT_DATASETS]
}
