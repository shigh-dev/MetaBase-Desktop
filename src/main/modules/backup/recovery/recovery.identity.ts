// src/main/modules/backup/recovery/recovery.identity.ts

import { entitlementDigest, decodePortableBinding, type PortableBinding } from '../../license/license.binding.store'
import { validatePortableEntitlement } from '../../license/license.portable.service'
// Draft only: no activation or registration seal is created here. The caller must prove possession
// of the NEW installation key and publish DB + vault together in the later startup transaction.
export function makeRecoveryBinding(token:string,tenantId:string,newIdentity:{installationIdHash:string;devicePublicKeyFingerprint:string},trustedMs=Date.now()):PortableBinding{
  const c=validatePortableEntitlement(token,tenantId,trustedMs)
  return decodePortableBinding(JSON.stringify({version:1,tenantId,licenseId:c.licenseId,installationIdHash:newIdentity.installationIdHash,devicePublicKeyFingerprint:newIdentity.devicePublicKeyFingerprint,entitlementSha256:entitlementDigest(token),lastTrustedMs:trustedMs}))
}

import { randomUUID,createPublicKey,createHash } from 'node:crypto'
import type { RecoveryRecord } from '../../password-recovery/password-recovery.store'
import type { InstallationIdentity } from '../../registration/registration.security'
import { openBackupDb,assertDatabaseIntegrity } from '../backup.sqlite'
import { BackupError } from '../../../../shared/contracts/backup/backup'
import { UUID_PATTERN } from '../../../../shared/contracts/license-portable'

/** Called only in the worker, after authenticated import and successful owner proof.
 * No historical IDs are overwritten. The old hub becomes historical, and exactly
 * one new local device/credential is enrolled. No old private key is imported. */
export function enrollRecoveredDevice(path:string,tenantId:string,ownerId:string,token:string,identity:InstallationIdentity,authenticator:RecoveryRecord):void {
  const claims=validatePortableEntitlement(token,tenantId)
  if(authenticator.tenantId!==tenantId||authenticator.userId!==ownerId||authenticator.deviceId!==identity.deviceId||!UUID_PATTERN.test(authenticator.factorId)||!Number.isSafeInteger(authenticator.lastStep)||authenticator.lastStep<0)throw new BackupError('INTEGRITY_FAILED')
  if(!UUID_PATTERN.test(identity.deviceId)||!UUID_PATTERN.test(ownerId)||!/^([a-f0-9]{64})$/.test(identity.installationIdHash)) throw new BackupError('INTEGRITY_FAILED')
  const key=createPublicKey(identity.publicKeyPem)
  if(key.asymmetricKeyType!=='ed25519'||createHash('sha256').update(key.export({type:'spki',format:'der'})).digest('hex')!==identity.publicKeyFingerprint)throw new BackupError('INTEGRITY_FAILED')
  const db=openBackupDb(path,false)
  try {
    db.transaction(()=>{
      const tenant=db.prepare("SELECT id FROM Tenant WHERE id=? AND status='ACTIVE'").get(tenantId)
      const hub=db.prepare("SELECT d.legalEntityId,d.branchId FROM Device d JOIN Branch b ON b.id=d.branchId AND b.tenantId=d.tenantId AND b.legalEntityId=d.legalEntityId JOIN LegalEntity l ON l.id=d.legalEntityId AND l.tenantId=d.tenantId WHERE d.tenantId=? AND d.isHub=1 AND d.status='RETIRED' AND b.status='ACTIVE' AND l.status='ACTIVE' LIMIT 2").all(tenantId) as {legalEntityId:string;branchId:string}[]
      const seats=db.prepare("SELECT count(*) AS n FROM UserMembership WHERE tenantId=? AND status='ACTIVE'").safeIntegers(true).get(tenantId) as {n:bigint}
      if(!tenant||hub.length!==1||seats.n>BigInt(claims.maxUsers)||db.prepare("SELECT 1 FROM Device WHERE status='ACTIVE' LIMIT 1").get())throw new BackupError('POLICY_PENDING')
      const now=new Date().toISOString()
      db.prepare('UPDATE Device SET isHub=0 WHERE tenantId=? AND isHub=1').run(tenantId)
      db.prepare(`INSERT INTO Device(id,tenantId,legalEntityId,branchId,assignedUserId,deviceCode,displayName,kind,status,trustStatus,installationIdHash,publicKeyFingerprint,activeCredentialVersion,isManaged,isHub,requiresReauthentication,enrolledAt,approvedAt,activatedAt,lastTrustVerifiedAt,updatedAt) VALUES(?,?,?,?,?,?,?,'DESKTOP_WORKSTATION','ACTIVE','VERIFIED',?,?,1,1,1,0,?,?,?,?,?)`).run(identity.deviceId,tenantId,hub[0].legalEntityId,hub[0].branchId,ownerId,'RECOVERY-'+identity.deviceId,'MetaBase Desktop',identity.installationIdHash,identity.publicKeyFingerprint,now,now,now,now,now)
      db.prepare(`INSERT INTO DeviceCredential(id,tenantId,deviceId,credentialVersion,purpose,status,keyAlgorithm,publicKey,publicKeyFingerprint,proofOfPossessionVerifiedAt,validFrom,activatedAt,updatedAt) VALUES(?,?,?,1,'AUTHENTICATION','ACTIVE','ED25519',?,?,?,?,?,?)`).run(randomUUID(),tenantId,identity.deviceId,identity.publicKeyPem,identity.publicKeyFingerprint,now,now,now,now)
      if(db.prepare("SELECT 1 FROM UserAuthenticator WHERE userId=? AND status='ACTIVE'").get(ownerId))throw new BackupError('INTEGRITY_FAILED')
      const usedAt=new Date(authenticator.lastStep*30_000).toISOString()
      db.prepare(`INSERT INTO UserAuthenticator(id,userId,authenticatorType,status,name,secretStorageRef,secretKeyVersion,issuer,accountLabel,algorithm,digits,periodSeconds,isPrimary,activatedAt,lastVerifiedAt,lastUsedAt,createdAt,updatedAt) VALUES(?,?,'TOTP','ACTIVE','MetaBase Password Recovery','password-recovery/v1',1,'MetaBase','Owner','SHA1',6,30,0,?,?,?,?,?)`).run(authenticator.factorId,ownerId,now,now,usedAt,now,now)
      assertDatabaseIntegrity(db)
    })()
    db.pragma('journal_mode = DELETE')
  }finally{db.close()}
}

/** Recover only a uniquely identifiable, previously active authentication credential.
 * Snapshot sanitization changes status but preserves the original lifecycle timestamps.
 * Never revive an actually revoked, superseded, suspended, lost or expired credential. */
export function findOriginalRecoveryCredential(path:string,tenantId:string,identity:InstallationIdentity):{credentialVersion:number;credentialExpiresAt:string|number|null}{
  const db=openBackupDb(path,true)
  try{
    const device=db.prepare(`SELECT id FROM Device WHERE id=? AND tenantId=? AND status='RETIRED' AND isHub=1 AND trustStatus='VERIFIED' AND publicKeyFingerprint=? AND activatedAt IS NOT NULL AND archivedAt IS NULL AND revokedAt IS NULL AND lostAt IS NULL AND retiredAt IS NULL AND suspendedAt IS NULL`).get(identity.deviceId,tenantId,identity.publicKeyFingerprint)
    const now=new Date().toISOString()
    const rows=db.prepare(`SELECT c.id,c.credentialVersion,c.expiresAt FROM DeviceCredential c WHERE c.tenantId=? AND c.deviceId=? AND c.purpose='AUTHENTICATION' AND c.status='REVOKED' AND c.keyAlgorithm='ED25519' AND c.publicKey=? AND c.publicKeyFingerprint=? AND c.proofOfPossessionVerifiedAt IS NOT NULL AND c.activatedAt IS NOT NULL AND c.revokedAt IS NULL AND c.supersededAt IS NULL AND c.suspendedAt IS NULL AND c.revocationReasonCode IS NULL AND (CASE WHEN typeof(c.validFrom)='integer' THEN julianday(c.validFrom/1000.0,'unixepoch') ELSE julianday(c.validFrom) END)<=julianday(?) AND (c.expiresAt IS NULL OR (CASE WHEN typeof(c.expiresAt)='integer' THEN julianday(c.expiresAt/1000.0,'unixepoch') ELSE julianday(c.expiresAt) END)>julianday(?)) LIMIT 2`).all(tenantId,identity.deviceId,identity.publicKeyPem,identity.publicKeyFingerprint,now,now) as {id:string;credentialVersion:number;expiresAt:string|number|null}[]
    const row=rows[0]
    if(!device||rows.length!==1||!row||!Number.isSafeInteger(row.credentialVersion)||row.credentialVersion<1||!(row.expiresAt===null||typeof row.expiresAt==='string'||typeof row.expiresAt==='number')||db.prepare('SELECT 1 FROM DeviceRevocation WHERE tenantId=? AND deviceId=? AND (credentialId IS NULL OR credentialId=?) LIMIT 1').get(tenantId,identity.deviceId,row.id))throw new BackupError('POLICY_PENDING')
    return {credentialVersion:row.credentialVersion,credentialExpiresAt:row.expiresAt}
  }finally{db.close()}
}
