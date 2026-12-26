// src/main/modules/backup/recovery/recovery.validation.ts
import { isPortableAuthorizationToken } from '../../license/license.portable.service'

import { BackupError } from '../../../../shared/contracts/backup/backup'
import { databaseSchemaHash, tableSchemaHash, quoteIdentifier as q } from '../backup.schema'
import { isPortableRecovery } from '../backup.manifest'
import type { RecordManifest } from '../backup.manifest'
import { assertDatabaseIntegrity, countRows, readSchema, type BackupDb } from '../backup.sqlite'
import { assertSingleTenant, assertBackupEntitlement } from '../backup.security'
import { FINAL_POLICY_TABLES, assertFinalPolicy } from '../backup.final-policy'
import { inspectPolicyCoverage } from '../backup.policy'
export function validateImportSchema(db:BackupDb,m:RecordManifest):void{
  const schema=readSchema(db);if(databaseSchemaHash(schema)!==m.schemaHash)throw new BackupError('SCHEMA_MISMATCH')
  const tables=schema.filter(t=>t.name!=='_prisma_migrations');if(tables.length!==m.tables.length)throw new BackupError('SCHEMA_MISMATCH')
  for(let i=0;i<tables.length;i++){const a=tables[i],b=m.tables[i];if(a.name!==b.name||tableSchemaHash(a)!==b.schemaHash||JSON.stringify(a.columns.map(c=>c.name))!==JSON.stringify(b.columns)||countRows(db,q(a.name))!==0n)throw new BackupError('SCHEMA_MISMATCH')}
  inspectPolicyCoverage(schema)
}
export function validateImportedData(db:BackupDb,m:RecordManifest,reviewed:ReadonlySet<string>):void{
  assertDatabaseIntegrity(db);assertSingleTenant(db.prepare('SELECT id FROM Tenant LIMIT 2').all() as Record<string,unknown>[],m.tenantId);assertBackupEntitlement(m.portableLicense,m.tenantId)
  for(let i=0;i<m.tables.length;i++){const table=m.tables[i],n=countRows(db,q(table.name));if(n!==BigInt(m.counts[i])||(n>0n&&!reviewed.has(table.name)))throw new BackupError('INTEGRITY_FAILED')}
  // Validate rather than silently repair untrusted archive content. More policies are required before activation.
  const unsafe=[
    "SELECT 1 FROM DocumentPrintHistory WHERE status IN ('CREATED','DISPATCHING','DISPATCHED') OR printerDeviceId IS NOT NULL OR printerKey IS NOT NULL OR spoolReference IS NOT NULL OR transportReference IS NOT NULL OR printerJobReference IS NOT NULL OR confirmationReference IS NOT NULL",
    "SELECT 1 FROM PrintJob WHERE status IN ('QUEUED','RENDERING','READY','SPOOLING','PRINTING','RETRY_PENDING','BLOCKED') OR printerDeviceId IS NOT NULL OR printerKey IS NOT NULL OR printerEndpointAlias IS NOT NULL OR spoolReference IS NOT NULL OR renderedArtifactReference IS NOT NULL OR spoolEncryptionKeyReference IS NOT NULL OR allowRetry<>0 OR isOfflineSpool<>0 OR printerSettingsSnapshot IS NOT NULL OR rendererSettingsSnapshot IS NOT NULL",
    'SELECT 1 FROM MediaAsset' ,'SELECT 1 FROM MediaVariant','SELECT 1 FROM MediaStorageLocation','SELECT 1 FROM RecoveryCode',
    'SELECT 1 FROM UserProfile WHERE avatarMediaAssetId IS NOT NULL OR coverMediaAssetId IS NOT NULL',
    'SELECT 1 FROM UserProfilePhotoHistory WHERE mediaAssetId IS NOT NULL',
    'SELECT 1 FROM BusinessProfile WHERE logoMediaAssetId IS NOT NULL','SELECT 1 FROM BranchProfile WHERE logoMediaAssetId IS NOT NULL',
    'SELECT 1 FROM DocumentTemplate WHERE logoMediaAssetId IS NOT NULL OR watermarkMediaAssetId IS NOT NULL',
    "SELECT 1 FROM UserSession WHERE status='ACTIVE' OR accessTokenHash IS NOT NULL OR refreshTokenHash IS NOT NULL OR refreshTokenFamilyId IS NOT NULL",
    "SELECT 1 FROM Device WHERE status IN ('ACTIVE','PENDING_APPROVAL','SUSPENDED') OR installationIdHash IS NOT NULL OR activeCredentialVersion<>0",
    "SELECT 1 FROM DeviceCredential WHERE status IN ('ACTIVE','PENDING','SUSPENDED')",
    "SELECT 1 FROM UserAuthenticator WHERE status<>'REVOKED' OR secretStorageRef IS NOT NULL OR registrationChallengeHash IS NOT NULL OR registrationExpiresAt IS NOT NULL OR isPrimary<>0",
    "SELECT 1 FROM AuthChallenge WHERE status='PENDING' OR challengeTokenHash IS NOT NULL OR verificationCodeHash IS NOT NULL OR challengeNonceHash IS NOT NULL",
    "SELECT 1 FROM Attachment WHERE mediaAssetId IS NOT NULL OR externalFileReference IS NOT NULL OR externalStorageProviderKey IS NOT NULL OR externalStorageObjectVersion IS NOT NULL OR encryptionKeyReference IS NOT NULL OR scanResultReference IS NOT NULL OR status<>'ARCHIVED' OR allowDownload<>0 OR allowPreview<>0 OR allowPrint<>0"
    ,"SELECT 1 FROM PosTerminal WHERE deviceId IS NOT NULL OR deviceFingerprint IS NOT NULL OR receiptPrinterKey IS NOT NULL OR cashDrawerDeviceKey IS NOT NULL OR barcodeScannerKey IS NOT NULL OR customerDisplayKey IS NOT NULL OR status='ACTIVE'",
    "SELECT 1 FROM PosSession WHERE status NOT IN ('CLOSED','FORCE_CLOSED','CANCELLED')"
  ]
  for(const sql of unsafe)if(db.prepare(sql+' LIMIT 1').get())throw new BackupError('INTEGRITY_FAILED')
  if(m.portableRecovery){
    const r=m.portableRecovery
    if(!isPortableRecovery(r)||!isPortableAuthorizationToken(m.portableLicense)||
      !db.prepare("SELECT 1 FROM UserAuthenticator WHERE id=? AND userId=? AND name='MetaBase Password Recovery' AND authenticatorType='TOTP' AND status='REVOKED' AND revokedAt IS NULL AND suspendedAt IS NULL AND algorithm='SHA1' AND digits=6 AND periodSeconds=30").get(r.factorId,r.userId)||
      !db.prepare("SELECT 1 FROM Device WHERE id=? AND tenantId=? AND status='RETIRED' AND isHub=1 AND trustStatus='VERIFIED' AND revokedAt IS NULL AND lostAt IS NULL").get(r.deviceId,m.tenantId))throw new BackupError('INTEGRITY_FAILED')
  }
  assertFinalPolicy(db)
  const modes=inspectPolicyCoverage(readSchema(db));const transformed=new Set([...FINAL_POLICY_TABLES,'Device','DeviceCredential','DeviceRevocation','DocumentAttachment','DocumentPrintHistory','SecurityEvent','CredentialEvent','BranchProfile','BusinessProfile','UserProfile','UserProfilePhotoHistory','DocumentTemplate','Attachment','UserSession','AuthChallenge','UserAuthenticator','PosTerminal','PrintJob'])
  for(const t of m.tables)if(modes[t.name]==='TRANSFORM_REQUIRED'&&!transformed.has(t.name)&&countRows(db,q(t.name))>0n)throw new BackupError('POLICY_PENDING')
}
