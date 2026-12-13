// src/main/modules/license/license.portable.service.ts

import { assertLicenseNotRevoked } from './license.crypto'
import { verifyPortableLicenseSignature } from './license.portable.crypto'
import { LICENSE_FULL_SUITE_FEATURE } from '../../../shared/contracts/license'
import type { PortableLicenseClaims } from '../../../shared/contracts/license-portable'
// Verification only. Does not authorize startup, write activation, or upgrade MB1.
export function validatePortableEntitlement(token: string, tenantId: string, nowMs = Date.now(), lastTrustedMs?: number): PortableLicenseClaims {
  const claims = verifyPortableLicenseSignature(token)
  assertLicenseNotRevoked(claims.licenseId)
  if (claims.tenantId !== tenantId) throw new Error('TENANT_MISMATCH')
  if (!Number.isSafeInteger(nowMs) || nowMs < 0 || (lastTrustedMs !== undefined && (!Number.isSafeInteger(lastTrustedMs) || lastTrustedMs < 0 || nowMs < lastTrustedMs))) throw new Error('CLOCK_UNTRUSTED')
  if (nowMs < Date.parse(claims.notBefore) || nowMs >= Date.parse(claims.expiresAt)) throw new Error('PORTABLE_LICENSE_OUTSIDE_VALIDITY')
  if (!claims.features.includes(LICENSE_FULL_SUITE_FEATURE)) throw new Error('PORTABLE_LICENSE_FEATURE_REQUIRED')
  return claims
}
