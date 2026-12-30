// src/shared/contracts/connect/connect.views.ts
import { isCloudError } from './connect.cloud'
import { isConnectConsentPolicy } from './connect.consent'
import { isConnectDeviceId,isConnectRelationshipRole,isConnectRequestId } from './connect.device-id'
import { connectRecord,isConnectLabel,isConnectPeerId } from './connect.protocol'
import { isConnectEndpoint,isPairDenial } from './connect.pairing'
import { isConnectDataset,isConnectDatasetList } from './connect.datasets'
import { CONNECT_PAGE_ROWS,isPageIndex } from './connect.read'
import type { ConnectStatus,TrustedPeerView,PendingPeerView } from './connect.transport'
import type { ConnectCacheInfo,ConnectCachePage,ConnectSyncStatus } from './connect.sync'
const time=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
function trusted(v:unknown):v is TrustedPeerView{return isConnectEndpoint(v)&&connectRecord(v)&&isConnectLabel(v.label)&&time(v.pairedAt)&&(v.shortId===undefined||isConnectDeviceId(v.shortId))&&((v.role===undefined&&v.requestId===undefined)||(isConnectRelationshipRole(v.role)&&isConnectRequestId(v.requestId)))&&(v.consentPolicy===undefined||(isConnectRelationshipRole(v.role)&&isConnectConsentPolicy(v.consentPolicy)))}
function pending(v:unknown):v is PendingPeerView{return isConnectEndpoint(v)&&connectRecord(v)&&isConnectLabel(v.label)&&time(v.expiresAt)&&(v.shortId===undefined||isConnectDeviceId(v.shortId))&&isConnectRequestId(v.requestId)}
export function isConnectStatus(v:unknown):v is ConnectStatus{return connectRecord(v)&&typeof v.running==='boolean'&&(v.consentPolicyReady===undefined||typeof v.consentPolicyReady==='boolean')&&(v.network===undefined||connectRecord(v.network)&&['ready','reconnecting','error'].includes(String(v.network.mode))&&(v.network.error===undefined||isCloudError(v.network.error)))&&(v.pendingRevocations===undefined||count(v.pendingRevocations))&&(v.pairReason===undefined||isPairDenial(v.pairReason))&&(v.pairOutcome===undefined||v.pairOutcome==='trusted'||v.pairOutcome==='denied'||v.pairOutcome==='expired')&&(v.shortId===undefined||isConnectDeviceId(v.shortId))&&(v.running?isConnectEndpoint(v.endpoint):v.endpoint===null)&&Array.isArray(v.peers)&&v.peers.every(trusted)&&Array.isArray(v.pending)&&v.pending.every(pending)&&Array.isArray(v.outgoing)&&v.outgoing.every(pending)&&(v.label===undefined||isConnectLabel(v.label))&&(v.health===undefined||(Array.isArray(v.health)&&v.health.every(h=>connectRecord(h)&&isConnectPeerId(h.peerId)&&(h.state==='reachable'||h.state==='unreachable'||h.state==='denied')&&time(h.checkedAt))))}
export function isConnectCacheInfo(v:unknown):v is ConnectCacheInfo{return connectRecord(v)&&time(v.capturedAt)&&time(v.receivedAt)&&time(v.expiresAt)&&v.expiresAt>v.receivedAt&&isConnectDatasetList(v.datasets)}
export function isConnectCachePage(v:unknown):v is ConnectCachePage{
 if(!connectRecord(v)||!isConnectDataset(v.dataset)||!Array.isArray(v.columns)||!v.columns.length||!v.columns.every(c=>typeof c==='string')||new Set(v.columns).size!==v.columns.length||!Array.isArray(v.rows)||v.rows.length>CONNECT_PAGE_ROWS||!time(v.capturedAt)||(v.nextIndex!==null&&!isPageIndex(v.nextIndex)))return false
 const width=v.columns.length;return v.rows.every(row=>Array.isArray(row)&&row.length===width&&row.every(c=>c===null||typeof c==='string'))
}
export function isConnectSyncStatus(v:unknown):v is ConnectSyncStatus{return connectRecord(v)&&(v.state==='syncing'||v.state==='complete'||v.state==='idle')&&isConnectPeerId(v.peerId)&&(v.dataset===null||isConnectDataset(v.dataset))&&count(v.pages)&&count(v.transferredBytes)&&(v.capturedAt===null||time(v.capturedAt))}
