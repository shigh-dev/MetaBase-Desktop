// src/shared/contracts/license-portable.ts

export const PORTABLE_LICENSE_PREFIX = 'MB2' as const
export const PORTABLE_LICENSE_DOMAIN = 'MetaBase-Business-License-V2\0' as const
export interface PortableLicenseClaims { readonly version: 2; readonly licenseId: string; readonly keyId: string; readonly tenantId: string; readonly edition: string; readonly features: readonly string[]; readonly maxUsers: number; readonly issuedAt: string; readonly notBefore: string; readonly expiresAt: string; readonly transferPolicy: 'BUSINESS_PORTABLE_OFFLINE' }
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const identifier = /^[a-zA-Z0-9._-]{1,64}$/
const feature = /^[a-z][a-z0-9.-]{1,63}$/
function date(v: unknown): v is string { if (typeof v !== 'string') return false; const d = new Date(v); return Number.isFinite(d.getTime()) && d.toISOString() === v }
export function canonicalPortableClaims(c: PortableLicenseClaims): string { return JSON.stringify({ version:c.version, licenseId:c.licenseId,keyId:c.keyId,tenantId:c.tenantId,edition:c.edition,features:c.features,maxUsers:c.maxUsers,issuedAt:c.issuedAt,notBefore:c.notBefore,expiresAt:c.expiresAt,transferPolicy:c.transferPolicy }) }
export function isPortableLicenseClaims(v: unknown): v is PortableLicenseClaims {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false
  const c = v as Record<string, unknown>
  return Object.keys(c).length === 11 && c.version === 2 && c.transferPolicy === 'BUSINESS_PORTABLE_OFFLINE' && typeof c.licenseId === 'string' && UUID_PATTERN.test(c.licenseId) && typeof c.tenantId === 'string' && UUID_PATTERN.test(c.tenantId) && typeof c.keyId === 'string' && identifier.test(c.keyId) && typeof c.edition === 'string' && identifier.test(c.edition) && Array.isArray(c.features) && c.features.length <= 128 && c.features.every((f: unknown) => typeof f === 'string' && feature.test(f)) && new Set(c.features).size === c.features.length && typeof c.maxUsers === 'number' && Number.isSafeInteger(c.maxUsers) && c.maxUsers >= 1 && c.maxUsers <= 100000 && date(c.issuedAt) && date(c.notBefore) && date(c.expiresAt) && c.issuedAt <= c.notBefore && c.notBefore < c.expiresAt
}
