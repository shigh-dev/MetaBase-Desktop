// src/main/modules/backup/backup.final-policy.ts

import { BackupError } from '../../../shared/contracts/backup/backup'
import { quoteIdentifier as q } from './backup.schema'
import type { BackupDb } from './backup.sqlite'
import { SYNC_POLICY_TABLES,applySyncPolicy,assertSyncPolicy } from './backup.sync-policy'

interface Rule {
  readonly table: string
  /** Data that must not be discarded, copied as a credential, or replayed. */
  readonly blocked?: string
  readonly set: string
  readonly unsafe: string
}

// These predicates refer only to trusted, fingerprinted schema columns. They are never
// constructed from archive values. Preserve IDs, relationships, business balances and
// completed outcome records; clear only operational credentials/references.
const RULES: readonly Rule[] = [
  {table:'BankAccount',
    blocked:'accountNumberCiphertext IS NOT NULL OR ibanCiphertext IS NOT NULL OR routingNumberCiphertext IS NOT NULL OR mobileWalletIdentifierCiphertext IS NOT NULL OR encryptionKeyReference IS NOT NULL OR integrationKey IS NOT NULL OR reconciliationSettings IS NOT NULL OR externalReference IS NOT NULL',
    set:'externalReference=NULL', unsafe:'externalReference IS NOT NULL'},
  {table:'BackgroundJob',
    blocked:"status NOT IN ('SUCCEEDED','FAILED','CANCELLED','DEAD_LETTER') AND (isFinancialJob=1 OR jobType IN ('DATA_IMPORT','SYNC_PUSH','SYNC_PULL','SYNC_RETRY','SYNC_RECONCILIATION','STOCK_REBUILD','FINANCIAL_RECONCILIATION')) OR (isFinancialJob=1 AND (payload IS NOT NULL OR result IS NOT NULL OR dependencyReferences IS NOT NULL))",
    set:"status=CASE WHEN status IN ('SUCCEEDED','FAILED','CANCELLED','DEAD_LETTER') THEN status ELSE 'CANCELLED' END, payload=NULL,result=NULL,dependencyReferences=NULL,workerNodeKey=NULL,workerDeviceId=NULL,leaseTokenHash=NULL,leaseOwnerKey=NULL,leaseAcquiredAt=NULL,leaseExpiresAt=NULL,lastHeartbeatAt=NULL,nextRetryAt=NULL,allowManualRetry=0,allowAutomaticRetry=0,lastErrorDetail=NULL",
    unsafe:"status NOT IN ('SUCCEEDED','FAILED','CANCELLED','DEAD_LETTER') OR payload IS NOT NULL OR result IS NOT NULL OR dependencyReferences IS NOT NULL OR workerNodeKey IS NOT NULL OR workerDeviceId IS NOT NULL OR leaseTokenHash IS NOT NULL OR leaseOwnerKey IS NOT NULL OR leaseAcquiredAt IS NOT NULL OR leaseExpiresAt IS NOT NULL OR lastHeartbeatAt IS NOT NULL OR nextRetryAt IS NOT NULL OR allowManualRetry<>0 OR allowAutomaticRetry<>0 OR lastErrorDetail IS NOT NULL"},
  {table:'JobAttempt',
    blocked:'resultSummary IS NOT NULL AND EXISTS (SELECT 1 FROM BackgroundJob j WHERE j.id=JobAttempt.backgroundJobId AND j.isFinancialJob=1)',
    set:"status=CASE WHEN status='STARTED' THEN 'ABORTED' ELSE status END,leaseTokenHash=NULL,executionTokenHash=NULL,executionReference=NULL,workerInstanceKey=NULL,lastHeartbeatAt=NULL,leaseExpiresAt=NULL,retryable=0,retryDelaySeconds=NULL,resultSummary=NULL,errorDetail=NULL",
    unsafe:"status='STARTED' OR leaseTokenHash IS NOT NULL OR executionTokenHash IS NOT NULL OR executionReference IS NOT NULL OR workerInstanceKey IS NOT NULL OR lastHeartbeatAt IS NOT NULL OR leaseExpiresAt IS NOT NULL OR retryable<>0 OR retryDelaySeconds IS NOT NULL OR resultSummary IS NOT NULL OR errorDetail IS NOT NULL"},
  {table:'BackupManifest',
    set:"status='ARCHIVED',verificationStatus='NOT_VERIFIED',storageProviderKey=NULL,storageObjectReference=NULL,storageObjectVersion=NULL,encryptionKeyReference=NULL,encryptionNonceReference=NULL,encryptionMetadata=NULL,verificationReference=NULL,verificationReport=NULL,backupSettingsSnapshot=NULL,errorDetail=NULL,artifactIntegrityVerified=0,chainIntegrityVerified=0",
    unsafe:"status<>'ARCHIVED' OR verificationStatus<>'NOT_VERIFIED' OR storageProviderKey IS NOT NULL OR storageObjectReference IS NOT NULL OR storageObjectVersion IS NOT NULL OR encryptionKeyReference IS NOT NULL OR encryptionNonceReference IS NOT NULL OR encryptionMetadata IS NOT NULL OR verificationReference IS NOT NULL OR verificationReport IS NOT NULL OR backupSettingsSnapshot IS NOT NULL OR errorDetail IS NOT NULL OR artifactIntegrityVerified<>0 OR chainIntegrityVerified<>0"},
  {table:'RestoreOperation',
    blocked:"status IN ('QUIESCING','SAFETY_BACKUP','RESTORING','VERIFYING','REINITIALIZING')",
    set:"status=CASE WHEN status IN ('COMPLETED','REJECTED','FAILED','CANCELLED','ROLLED_BACK') THEN status ELSE 'CANCELLED' END,targetStorageReference=NULL,explicitAuthorizationReference=NULL,approvalReference=NULL,restoreSettingsSnapshot=NULL,exclusiveAccessAcquired=0,allowOverwriteExisting=0,allowRestoreToNewInstance=0,failureDetail=NULL",
    unsafe:"status NOT IN ('COMPLETED','REJECTED','FAILED','CANCELLED','ROLLED_BACK') OR targetStorageReference IS NOT NULL OR explicitAuthorizationReference IS NOT NULL OR approvalReference IS NOT NULL OR restoreSettingsSnapshot IS NOT NULL OR exclusiveAccessAcquired<>0 OR allowOverwriteExisting<>0 OR allowRestoreToNewInstance<>0 OR failureDetail IS NOT NULL"},
  {table:'EnrollmentInvitation',
    // tokenHash is NOT NULL UNIQUE. Use the already unique row ID in an impossible
    // token-hash namespace; keep the historical invitation FK for device records.
    set:"status=CASE WHEN status='ACTIVE' THEN 'REVOKED' ELSE status END,tokenHash='restored-revoked:'||id,tokenHint=NULL",
    unsafe:"status='ACTIVE' OR tokenHash<>('restored-revoked:'||id) OR tokenHint IS NOT NULL"},
  {table:'EnrollmentRequest',
    set:"status=CASE WHEN status IN ('PENDING','CHALLENGED','PROOF_VERIFIED') THEN 'CANCELLED' ELSE status END,installationIdHash=NULL,challengeHash=NULL,proofSignature=NULL,proofAlgorithm=NULL,challengeExpiresAt=NULL,requestIpHash=NULL,requestUserAgentHash=NULL,trustEvidenceHash=NULL,attestationSummary=NULL",
    unsafe:"status IN ('PENDING','CHALLENGED','PROOF_VERIFIED') OR installationIdHash IS NOT NULL OR challengeHash IS NOT NULL OR proofSignature IS NOT NULL OR proofAlgorithm IS NOT NULL OR challengeExpiresAt IS NOT NULL OR requestIpHash IS NOT NULL OR requestUserAgentHash IS NOT NULL OR trustEvidenceHash IS NOT NULL OR attestationSummary IS NOT NULL"},
  {table:'Notification',
    set:"status=CASE WHEN status IN ('DRAFT','PENDING') THEN 'CANCELLED' ELSE status END,allowExternalDelivery=0,scheduledAt=NULL,actionType=NULL,actionTargetType=NULL,actionTargetId=NULL,actionRoute=NULL,payload=NULL",
    unsafe:"status IN ('DRAFT','PENDING') OR allowExternalDelivery<>0 OR scheduledAt IS NOT NULL OR actionType IS NOT NULL OR actionTargetType IS NOT NULL OR actionTargetId IS NOT NULL OR actionRoute IS NOT NULL OR payload IS NOT NULL"},
  {table:'NotificationDeliveryAttempt',
    set:"status=CASE WHEN status IN ('PENDING','PROCESSING','RETRY_SCHEDULED') THEN 'CANCELLED' ELSE status END,providerKey=NULL,providerMessageId=NULL,providerRequestId=NULL,destinationHash=NULL,destinationHint=NULL,errorMessageSafe=NULL,retryable=0,nextRetryAt=NULL,scheduledAt=NULL",
    unsafe:"status IN ('PENDING','PROCESSING','RETRY_SCHEDULED') OR providerKey IS NOT NULL OR providerMessageId IS NOT NULL OR providerRequestId IS NOT NULL OR destinationHash IS NOT NULL OR destinationHint IS NOT NULL OR errorMessageSafe IS NOT NULL OR retryable<>0 OR nextRetryAt IS NOT NULL OR scheduledAt IS NOT NULL"},
  {table:'ReportExport',
    set:"status=CASE WHEN status IN ('REQUESTED','QUEUED','GENERATING') THEN 'CANCELLED' WHEN status='READY' THEN 'ARCHIVED' ELSE status END,storageProviderKey=NULL,storageObjectReference=NULL,storageObjectVersion=NULL,storageRegionCode=NULL,encryptionKeyReference=NULL,signedDownloadReference=NULL,downloadTokenHash=NULL,allowDownload=0,allowSharing=0,deliveryReference=NULL,executionReference=NULL,renderSettingsSnapshot=NULL,exportManifest=NULL,failureDetail=NULL",
    unsafe:"status IN ('REQUESTED','QUEUED','GENERATING','READY') OR storageProviderKey IS NOT NULL OR storageObjectReference IS NOT NULL OR storageObjectVersion IS NOT NULL OR storageRegionCode IS NOT NULL OR encryptionKeyReference IS NOT NULL OR signedDownloadReference IS NOT NULL OR downloadTokenHash IS NOT NULL OR allowDownload<>0 OR allowSharing<>0 OR deliveryReference IS NOT NULL OR executionReference IS NOT NULL OR renderSettingsSnapshot IS NOT NULL OR exportManifest IS NOT NULL OR failureDetail IS NOT NULL"},
  {table:'ReportSnapshot',
    set:"status=CASE WHEN status IN ('QUEUED','GENERATING') THEN 'INVALIDATED' ELSE status END,resultStorageReference=NULL,resultStorageProviderKey=NULL,encryptionKeyReference=NULL,executionReference=NULL,snapshotManifest=NULL,failureDetail=NULL",
    unsafe:"status IN ('QUEUED','GENERATING') OR resultStorageReference IS NOT NULL OR resultStorageProviderKey IS NOT NULL OR encryptionKeyReference IS NOT NULL OR executionReference IS NOT NULL OR snapshotManifest IS NOT NULL OR failureDetail IS NOT NULL"},
  // Even an otherwise reviewed report schedule may deliver to an old destination.
  {table:'ReportSchedule',set:"status=CASE WHEN status='ACTIVE' THEN 'PAUSED' ELSE status END,destinationSettings=NULL,nextRunAt=NULL,lastExecutionReference=NULL,allowAutomaticRetry=0",unsafe:"status='ACTIVE' OR destinationSettings IS NOT NULL OR nextRunAt IS NOT NULL OR lastExecutionReference IS NOT NULL OR allowAutomaticRetry<>0"}
]

export const FINAL_POLICY_TABLES: readonly string[] = Object.freeze([...RULES.map(r=>r.table),...SYNC_POLICY_TABLES])

function assertAbsent(db: BackupDb, rule: Rule, predicate: string, code: 'POLICY_PENDING'|'INTEGRITY_FAILED'): void {
  if(db.prepare(`SELECT 1 FROM ${q(rule.table)} WHERE ${predicate} LIMIT 1`).get()) throw new BackupError(code)
}

/** Apply only on a disposable snapshot inside the caller's transaction. */
export function applyFinalPolicy(db: BackupDb): void {
  if(!db.inTransaction) throw new BackupError('INTEGRITY_FAILED')
  for(const rule of RULES) if(rule.blocked) assertAbsent(db,rule,rule.blocked,'POLICY_PENDING')
  for(const rule of RULES) db.exec(`UPDATE ${q(rule.table)} SET ${rule.set} WHERE ${rule.unsafe}`)
  applySyncPolicy(db)
  assertFinalPolicy(db)
}

/** An imported archive is untrusted even if it was encrypted with a valid recovery key. */
export function assertFinalPolicy(db: BackupDb): void {
  assertSyncPolicy(db)
  for(const rule of RULES){
    if(rule.blocked) assertAbsent(db,rule,rule.blocked,'POLICY_PENDING')
    assertAbsent(db,rule,rule.unsafe,'INTEGRITY_FAILED')
  }
}
