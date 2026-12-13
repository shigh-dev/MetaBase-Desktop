// src/main/modules/license/license.binding.store.ts

import { createHash } from 'node:crypto'
import { UUID_PATTERN } from '../../../shared/contracts/license-portable'
export interface PortableBinding { readonly version: 1; readonly tenantId: string; readonly licenseId: string; readonly installationIdHash: string; readonly devicePublicKeyFingerprint: string; readonly entitlementSha256: string; readonly lastTrustedMs: number }
const hex = /^[0-9a-f]{64}$/
export function entitlementDigest(token: string): string { return createHash('sha256').update(token,'utf8').digest('hex') }
// Serialization for the existing protected vault. Persistence and commit are deliberately separate.
export function decodePortableBinding(text: string): PortableBinding {
  if (text.length > 4096) throw new Error('PORTABLE_BINDING_INVALID')
  const v = JSON.parse(text) as Partial<PortableBinding> | null
  if (!v || Object.keys(v).length !== 7 || v.version !== 1 || typeof v.tenantId !== 'string' || !UUID_PATTERN.test(v.tenantId) || typeof v.licenseId !== 'string' || !UUID_PATTERN.test(v.licenseId) || typeof v.installationIdHash !== 'string' || !hex.test(v.installationIdHash) || typeof v.devicePublicKeyFingerprint !== 'string' || !hex.test(v.devicePublicKeyFingerprint) || typeof v.entitlementSha256 !== 'string' || !hex.test(v.entitlementSha256) || typeof v.lastTrustedMs !== 'number' || !Number.isSafeInteger(v.lastTrustedMs) || v.lastTrustedMs < 0) throw new Error('PORTABLE_BINDING_INVALID')
  return Object.freeze(v as PortableBinding)
}
export function assertBindingMatches(binding: PortableBinding, expected: Omit<PortableBinding,'version'|'lastTrustedMs'>): void {
  if (binding.tenantId !== expected.tenantId || binding.licenseId !== expected.licenseId || binding.installationIdHash !== expected.installationIdHash || binding.devicePublicKeyFingerprint !== expected.devicePublicKeyFingerprint || binding.entitlementSha256 !== expected.entitlementSha256) throw new Error('PORTABLE_BINDING_MISMATCH')
}
