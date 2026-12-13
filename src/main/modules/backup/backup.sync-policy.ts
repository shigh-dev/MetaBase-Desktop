// src/main/modules/backup/backup.sync-policy.ts
import { BackupError } from '../../../shared/contracts/backup/backup'
import { quoteIdentifier as q } from './backup.schema'
import type { BackupDb } from './backup.sqlite'

interface Rule { table:string; blocked?:string; set:string; unsafe:string }
// No sync engine is currently shipped. Preserve historical IDs, sequence numbers,
// financial evidence and hashes. Never turn unresolved events into completed ones.
// Opaque protocol payloads/manifests require a future, reviewed codec; do not erase them.
const rules:readonly Rule[]=[
 {table:'SyncPeer',blocked:'capabilities IS NOT NULL OR allowedScopes IS NOT NULL OR allowedAggregateTypes IS NOT NULL OR allowedEventTypes IS NOT NULL',
  set:"status='RETIRED',trustStatus='REVOKED',allowPush=0,allowPull=0,allowSnapshotTransfer=0,isAuthoritativeHub=0,endpointReference=NULL,publicKeyReference=NULL,lastHandshakeReference=NULL,lastHandshakeNonceHash=NULL,enrollmentReference=NULL",
  unsafe:"status<>'RETIRED' OR trustStatus<>'REVOKED' OR allowPush<>0 OR allowPull<>0 OR allowSnapshotTransfer<>0 OR isAuthoritativeHub<>0 OR endpointReference IS NOT NULL OR publicKeyReference IS NOT NULL OR lastHandshakeReference IS NOT NULL OR lastHandshakeNonceHash IS NOT NULL OR enrollmentReference IS NOT NULL"},
 {table:'SyncCursor',set:'requiresRescan=1,requiresFullReconciliation=1',unsafe:'requiresRescan<>1 OR requiresFullReconciliation<>1'},
 {table:'SyncBatch',blocked:"status NOT IN ('ACKNOWLEDGED','FAILED','CANCELLED','EXPIRED') OR manifest IS NOT NULL OR payloadStorageReference IS NOT NULL OR (status<>'ACKNOWLEDGED' AND eventCount<>0)",
  set:'requiresReconciliation=1,maximumRetryCount=0,nextRetryAt=NULL,lastErrorDetail=NULL',unsafe:'requiresReconciliation<>1 OR maximumRetryCount<>0 OR nextRetryAt IS NOT NULL OR lastErrorDetail IS NOT NULL'},
 {table:'SyncCheckpoint',blocked:"status NOT IN ('COMMITTED','INVALIDATED','FAILED','ARCHIVED') OR snapshotManifest IS NOT NULL OR snapshotStorageReference IS NOT NULL",
  set:"status='ARCHIVED',requiresReconciliation=1,verificationReference=NULL,reconciliationReference=NULL",unsafe:"status<>'ARCHIVED' OR requiresReconciliation<>1 OR verificationReference IS NOT NULL OR reconciliationReference IS NOT NULL"},
 {table:'SyncConflict',blocked:"status NOT IN ('RESOLVED','REJECTED','CLOSED') OR conflictSummary IS NOT NULL OR proposedResolution IS NOT NULL OR resolutionEvidence IS NOT NULL",
  set:'requiresManualResolution=0,requiresOnlineAuthorization=1,assignedToMembershipId=NULL,resolutionApprovalReference=NULL',unsafe:'requiresManualResolution<>0 OR requiresOnlineAuthorization<>1 OR assignedToMembershipId IS NOT NULL OR resolutionApprovalReference IS NOT NULL'},
 {table:'SyncInbox',blocked:"status NOT IN ('APPLIED','REJECTED') OR payload IS NOT NULL OR metadata IS NOT NULL",
  set:'requiresManualReview=0',unsafe:'requiresManualReview<>0'},
 // Payload is mandatory and has no defined application codec. Preserve only the
 // explicitly empty object in an already archived row; block every real payload.
 {table:'SyncOutbox',blocked:"status<>'ARCHIVED' OR typeof(payload)<>'text' OR trim(payload)<>'{}' OR metadata IS NOT NULL",
  set:'deliveryPriority=0',unsafe:'deliveryPriority<>0'}
]
export const SYNC_POLICY_TABLES:readonly string[]=Object.freeze(rules.map(r=>r.table))
function assertAbsent(db:BackupDb,r:Rule,predicate:string,code:'POLICY_PENDING'|'INTEGRITY_FAILED'){if(db.prepare(`SELECT 1 FROM ${q(r.table)} WHERE ${predicate} LIMIT 1`).get())throw new BackupError(code)}
export function applySyncPolicy(db:BackupDb):void{
 if(!db.inTransaction)throw new BackupError('INTEGRITY_FAILED')
 for(const r of rules)if(r.blocked)assertAbsent(db,r,r.blocked,'POLICY_PENDING')
 for(const r of rules)db.exec(`UPDATE ${q(r.table)} SET ${r.set} WHERE ${r.unsafe}`)
 assertSyncPolicy(db)
}
export function assertSyncPolicy(db:BackupDb):void{
 for(const r of rules){if(r.blocked)assertAbsent(db,r,r.blocked,'POLICY_PENDING');assertAbsent(db,r,r.unsafe,'INTEGRITY_FAILED')}
}
