// src/main/modules/license/license.activation-v2.ts

import { LICENSE_FORMAT_VERSION, LICENSE_FULL_SUITE_FEATURE, type LicenseClaimsV1 } from '../../../shared/contracts/license'
import { LicenseSignatureError, assertLicenseNotRevoked, verifyLicenseSignature } from './license.crypto'
import { verifyPortableLicenseSignature } from './license.portable.crypto'

interface VerifiedLocalContext {
  tenantId: string
  installationIdHash: string
  devicePublicKeyFingerprint: string
}

/** Internal authorization view only; never produces a signed MB1 token or issuer signature.
 * The caller must first verify the local registration seal and device key/credential. */
export function claimsForInstallation(token: string, context: VerifiedLocalContext): LicenseClaimsV1 {
  if (!token.startsWith('MB2.')) return verifyLicenseSignature(token)
  let portable: ReturnType<typeof verifyPortableLicenseSignature>
  try { portable = verifyPortableLicenseSignature(token) }
  catch { throw new LicenseSignatureError('INVALID') }
  assertLicenseNotRevoked(portable.licenseId)
  if (portable.tenantId !== context.tenantId) throw new LicenseSignatureError('TENANT_MISMATCH')
  if (!portable.features.includes(LICENSE_FULL_SUITE_FEATURE)) throw new LicenseSignatureError('BLOCKED')
  return {
    version: LICENSE_FORMAT_VERSION, licenseId: portable.licenseId, keyId: portable.keyId,
    tenantId: portable.tenantId, installationIdHash: context.installationIdHash,
    devicePublicKeyFingerprint: context.devicePublicKeyFingerprint,
    edition: portable.edition, features: [...portable.features], maxUsers: portable.maxUsers,
    // MB2 does not grant more than one active device within one installation.
    // Disconnected copies of the business cannot be globally counted offline.
    maxDevices: 1, issuedAt: portable.issuedAt, notBefore: portable.notBefore, expiresAt: portable.expiresAt
  }
}
