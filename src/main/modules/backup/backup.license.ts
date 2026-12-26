// src/main/modules/backup/backup.license.ts
import { LICENSE_FULL_SUITE_FEATURE } from '../../../shared/contracts/license'
import { verifyLicenseSignature,assertLicenseNotRevoked } from '../license/license.crypto'
import { verifyPortableAuthorization } from '../license/license.portable.service'

/** A signed archive credential is evidence of its tenant, never activation on a new device.
 * Historical archives remain readable after license expiry; live operations must independently
 * authorize the current installation. No signing key or device private key is exported. */
export function verifyBackupLicense(token:string,tenantId:string){
  const claims=token.startsWith('MB1.')?verifyLicenseSignature(token):verifyPortableAuthorization(token)
  assertLicenseNotRevoked(claims.licenseId)
  if(claims.tenantId!==tenantId||(token.startsWith('MB2.')&&!claims.features.includes(LICENSE_FULL_SUITE_FEATURE)))throw new Error('BACKUP_LICENSE_MISMATCH')
  return claims
}
export function verifyLiveBackupLicense(token:string,tenantId:string,identity:{installationIdHash:string;publicKeyFingerprint:string},now=Date.now(),lastObserved=0){
  const claims=verifyBackupLicense(token,tenantId)
  if(!Number.isSafeInteger(now)||!Number.isSafeInteger(lastObserved)||lastObserved<0||now<lastObserved||now<Date.parse(claims.notBefore)||now>=Date.parse(claims.expiresAt))throw new Error('BACKUP_LICENSE_INVALID')
  if('installationIdHash' in claims&&(claims.installationIdHash!==identity.installationIdHash||claims.devicePublicKeyFingerprint!==identity.publicKeyFingerprint))throw new Error('BACKUP_LICENSE_MISMATCH')
  return claims
}

/** Historical MB1 evidence and current local MB1 authorization must bind to the
 * same original installation. A renewal on that installation is allowed. */
export function verifyOriginalBackupLicense(historical:string,current:string,tenantId:string,identity:{installationIdHash:string;publicKeyFingerprint:string},now=Date.now()){
  const archive=verifyBackupLicense(historical,tenantId)
  const active=verifyLiveBackupLicense(current,tenantId,identity,now)
  if(archive.version!==1||active.version!==1||archive.installationIdHash!==identity.installationIdHash||archive.devicePublicKeyFingerprint!==identity.publicKeyFingerprint)throw new Error('BACKUP_LICENSE_MISMATCH')
  return active
}
