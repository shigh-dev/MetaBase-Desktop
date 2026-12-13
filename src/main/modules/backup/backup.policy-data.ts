// src/main/modules/backup/backup.policy-data.ts

import { BackupError } from '../../../shared/contracts/backup/backup'
import { FINAL_POLICY_TABLES, applyFinalPolicy } from './backup.final-policy'
import { inspectPolicyCoverage } from './backup.policy'
import { quoteIdentifier as q } from './backup.schema'
import { assertDatabaseIntegrity, countRows, readSchema, type BackupDb } from './backup.sqlite'
// This function accepts ONLY a disposable snapshot. Never call against the live database.
// Unreviewed nonempty tables fail closed. Review lists are trusted application configuration,
// not a renderer parameter or a value taken from the archive.
const dropped = new Set(['RecoveryCode','MediaStorageLocation','MediaVariant','MediaAsset'])
const retainUnchanged = new Set(['DeviceRevocation','DocumentAttachment','SecurityEvent','CredentialEvent'])
const updates: Readonly<Record<string,string>> = Object.freeze({
  DocumentPrintHistory: "status=CASE WHEN status IN ('CREATED','DISPATCHING','DISPATCHED') THEN 'CANCELLED' ELSE status END,printerDeviceId=NULL,printerKey=NULL,spoolReference=NULL,transportReference=NULL,printerJobReference=NULL,confirmationReference=NULL",
  PrintJob: "status=CASE WHEN status IN ('QUEUED','RENDERING','READY','SPOOLING','PRINTING','RETRY_PENDING','BLOCKED') THEN 'CANCELLED' ELSE status END,printerDeviceId=NULL,printerKey=NULL,printerEndpointAlias=NULL,spoolReference=NULL,renderedArtifactReference=NULL,spoolEncryptionKeyReference=NULL,allowRetry=0,isOfflineSpool=0,printerSettingsSnapshot=NULL,rendererSettingsSnapshot=NULL",
  BranchProfile: 'logoMediaAssetId=NULL', BusinessProfile: 'logoMediaAssetId=NULL',
  UserProfile: 'avatarMediaAssetId=NULL,coverMediaAssetId=NULL',
  UserProfilePhotoHistory: 'mediaAssetId=NULL',
  DocumentTemplate: 'logoMediaAssetId=NULL,watermarkMediaAssetId=NULL',
  Attachment: "mediaAssetId=NULL,externalFileReference=NULL,externalStorageProviderKey=NULL,externalStorageObjectVersion=NULL,encryptionKeyReference=NULL,scanResultReference=NULL,status='ARCHIVED',allowDownload=0,allowPreview=0,allowPrint=0",
  UserSession: "status=CASE WHEN status='ACTIVE' THEN 'REVOKED' ELSE status END,accessTokenHash=NULL,refreshTokenHash=NULL,refreshTokenFamilyId=NULL",
  AuthChallenge: "status=CASE WHEN status='PENDING' THEN 'CANCELLED' ELSE status END,challengeTokenHash=NULL,verificationCodeHash=NULL,challengeNonceHash=NULL",
  UserAuthenticator: "status='REVOKED',secretStorageRef=NULL,registrationChallengeHash=NULL,registrationExpiresAt=NULL,isPrimary=0",
  Device: "status=CASE WHEN status IN ('ACTIVE','PENDING_APPROVAL','SUSPENDED') THEN 'RETIRED' ELSE status END,installationIdHash=NULL,activeCredentialVersion=0,requiresReauthentication=1",
  DeviceCredential: "status=CASE WHEN status IN ('ACTIVE','PENDING','SUSPENDED') THEN 'REVOKED' ELSE status END",
  PosTerminal: "deviceId=NULL,deviceFingerprint=NULL,receiptPrinterKey=NULL,cashDrawerDeviceKey=NULL,barcodeScannerKey=NULL,customerDisplayKey=NULL,status=CASE WHEN status='ACTIVE' THEN 'DISABLED' ELSE status END"
})
export function sanitizeSnapshot(db: BackupDb, reviewed: ReadonlySet<string>): void {
  const schema=readSchema(db), modes=inspectPolicyCoverage(schema)
  db.transaction(() => {
    for (const t of schema) {
      if (modes[t.name]==='MIGRATION_METADATA') continue
      if (countRows(db,q(t.name))===0n) continue
      if (!reviewed.has(t.name)) throw new BackupError('POLICY_PENDING')
      if (modes[t.name]==='TRANSFORM_REQUIRED' && !dropped.has(t.name) && !retainUnchanged.has(t.name) && !Object.hasOwn(updates,t.name) && !FINAL_POLICY_TABLES.includes(t.name)) throw new BackupError('POLICY_PENDING')
    }
    // Avoid changing the meaning of a still-open cash register or a device-bound bank secret.
    if (db.prepare("SELECT 1 FROM PosSession WHERE status NOT IN ('CLOSED','FORCE_CLOSED','CANCELLED') LIMIT 1").get()) throw new BackupError('POLICY_PENDING')
    applyFinalPolicy(db)
    for (const [table,sql] of Object.entries(updates)) db.exec(`UPDATE ${q(table)} SET ${sql}`)
    // No media files or media asset rows leave this snapshot. Preserve attachment/history records.
    for (const name of ['RecoveryCode','MediaStorageLocation','MediaVariant','MediaAsset']) db.exec(`DELETE FROM ${q(name)}`)
    assertDatabaseIntegrity(db)
  })()
}
