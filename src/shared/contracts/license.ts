// src\shared\contracts\license.ts

export const LICENSE_FORMAT_VERSION = 1 as const
export const LICENSE_PREFIX = 'MB1' as const
export const LICENSE_FULL_SUITE_FEATURE = 'metabase-desktop-full' as const

export const LICENSE_REQUEST_SIGNING_DOMAIN =
  'MetaBase-Activation-Request-V1\0' as const

export const LICENSE_METHODS = {
  STATUS: 'license.status',
  REQUEST: 'license.request',
  ACTIVATE: 'license.activate'
} as const

export type LicenseStatus =
  | 'REQUIRED'
  | 'ACTIVE'
  | 'EXPIRED'
  | 'INVALID'
  | 'DEVICE_MISMATCH'
  | 'TENANT_MISMATCH'
  | 'CLOCK_UNTRUSTED'
  | 'REVOKED'
  | 'BLOCKED'

export interface LicenseClaimsV1 {
  version: typeof LICENSE_FORMAT_VERSION
  licenseId: string
  keyId: string

  tenantId: string
  installationIdHash: string
  devicePublicKeyFingerprint: string

  edition: string
  features: string[]
  maxUsers: number
  maxDevices: number

  issuedAt: string
  notBefore: string
  expiresAt: string
}

export interface LicenseIssuanceRequestV1 {
  version: typeof LICENSE_FORMAT_VERSION
  requestId: string
  tenantId: string
  installationIdHash: string
  devicePublicKeyFingerprint: string
  devicePublicKeyPem: string
  createdAt: string
  proof: string
}

export type UnsignedLicenseIssuanceRequestV1 =
  Omit<LicenseIssuanceRequestV1, 'proof'>

export interface LicenseActivationRequest {
  licenseKey: string
}

export interface LicenseActivationResult {
  state: 'ACTIVE'
  licenseId: string
  expiresAt: string
}

export interface LicenseStatusResult {
  state: LicenseStatus
  licenseId?: string
  expiresAt?: string
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

const HEX_256 = /^[0-9a-f]{64}$/
const IDENTIFIER = /^[a-zA-Z0-9._-]{1,64}$/
const FEATURE = /^[a-z][a-z0-9.-]{1,63}$/

const ISO_UTC =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/

const LICENSE_PATTERN =
  /^MB[12]\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/

const PUBLIC_KEY_PATTERN =
  /^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=\r\n]+-----END PUBLIC KEY-----\r?\n?$/

const ED25519_SIGNATURE_PATTERN =
  /^[A-Za-z0-9_-]{86}$/

function record(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  )
}

function exactFields(
  value: Record<string, unknown>,
  fields: readonly string[]
): boolean {
  return (
    Object.keys(value).length === fields.length &&
    fields.every((field) =>
      Object.hasOwn(value, field)
    )
  )
}

function validDate(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    !ISO_UTC.test(value)
  ) {
    return false
  }

  const parsed = new Date(value)

  if (!Number.isFinite(parsed.getTime())) {
    return false
  }

  const normalized = parsed.toISOString()

  return (
    normalized === value ||
    normalized.replace('.000Z', 'Z') === value
  )
}

function validPositiveInteger(
  value: unknown,
  max: number
): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 1 &&
    value <= max
  )
}

export function canonicalLicenseIssuanceRequestV1(
  request: UnsignedLicenseIssuanceRequestV1
): string {
  return JSON.stringify({
    version: request.version,
    requestId: request.requestId,
    tenantId: request.tenantId,
    installationIdHash: request.installationIdHash,
    devicePublicKeyFingerprint:
      request.devicePublicKeyFingerprint,
    devicePublicKeyPem: request.devicePublicKeyPem,
    createdAt: request.createdAt
  })
}

export function isLicenseIssuanceRequestV1(
  value: unknown
): value is LicenseIssuanceRequestV1 {
  if (
    !record(value) ||
    !exactFields(value, [
      'version',
      'requestId',
      'tenantId',
      'installationIdHash',
      'devicePublicKeyFingerprint',
      'devicePublicKeyPem',
      'createdAt',
      'proof'
    ])
  ) {
    return false
  }

  return (
    value.version === LICENSE_FORMAT_VERSION &&
    typeof value.requestId === 'string' &&
    UUID.test(value.requestId) &&
    typeof value.tenantId === 'string' &&
    UUID.test(value.tenantId) &&
    typeof value.installationIdHash === 'string' &&
    HEX_256.test(value.installationIdHash) &&
    typeof value.devicePublicKeyFingerprint === 'string' &&
    HEX_256.test(value.devicePublicKeyFingerprint) &&
    typeof value.devicePublicKeyPem === 'string' &&
    value.devicePublicKeyPem.length <= 1024 &&
    PUBLIC_KEY_PATTERN.test(value.devicePublicKeyPem) &&
    validDate(value.createdAt) &&
    typeof value.proof === 'string' &&
    ED25519_SIGNATURE_PATTERN.test(value.proof)
  )
}

export function isLicenseClaimsV1(
  value: unknown
): value is LicenseClaimsV1 {
  if (
    !record(value) ||
    !exactFields(value, [
      'version',
      'licenseId',
      'keyId',
      'tenantId',
      'installationIdHash',
      'devicePublicKeyFingerprint',
      'edition',
      'features',
      'maxUsers',
      'maxDevices',
      'issuedAt',
      'notBefore',
      'expiresAt'
    ])
  ) {
    return false
  }

  if (
    value.version !== LICENSE_FORMAT_VERSION ||
    typeof value.licenseId !== 'string' ||
    !UUID.test(value.licenseId) ||
    typeof value.tenantId !== 'string' ||
    !UUID.test(value.tenantId) ||
    typeof value.keyId !== 'string' ||
    !IDENTIFIER.test(value.keyId) ||
    typeof value.installationIdHash !== 'string' ||
    !HEX_256.test(value.installationIdHash) ||
    typeof value.devicePublicKeyFingerprint !== 'string' ||
    !HEX_256.test(value.devicePublicKeyFingerprint) ||
    typeof value.edition !== 'string' ||
    !IDENTIFIER.test(value.edition)
  ) {
    return false
  }

  if (
    !Array.isArray(value.features) ||
    value.features.length > 128 ||
    !value.features.every(
      (feature) =>
        typeof feature === 'string' &&
        FEATURE.test(feature)
    ) ||
    new Set(value.features).size !== value.features.length ||
    !validPositiveInteger(value.maxUsers, 100_000) ||
    !validPositiveInteger(value.maxDevices, 10_000)
  ) {
    return false
  }

  if (
    !validDate(value.issuedAt) ||
    !validDate(value.notBefore) ||
    !validDate(value.expiresAt)
  ) {
    return false
  }

  const issued = Date.parse(value.issuedAt)
  const starts = Date.parse(value.notBefore)
  const expires = Date.parse(value.expiresAt)

  return issued <= starts && starts < expires
}

export function isLicenseActivationRequest(
  value: unknown
): value is LicenseActivationRequest {
  if (
    !record(value) ||
    !exactFields(value, ['licenseKey']) ||
    typeof value.licenseKey !== 'string'
  ) {
    return false
  }

  return (
    value.licenseKey.length >= 80 &&
    value.licenseKey.length <= 8192 &&
    LICENSE_PATTERN.test(value.licenseKey)
  )
}
