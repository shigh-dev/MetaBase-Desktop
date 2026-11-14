// src/shared/contracts/license.ts

export const LICENSE_FORMAT_VERSION = 1 as const
export const LICENSE_PREFIX = 'MB1' as const

export const LICENSE_METHODS = {
  STATUS: 'license.status',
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

function record(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  )
}

function validDate(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    ISO_UTC.test(value) &&
    Number.isFinite(Date.parse(value))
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

export function isLicenseClaimsV1(
  value: unknown
): value is LicenseClaimsV1 {
  if (!record(value)) {
    return false
  }

  const expected = [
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
  ]

  if (
    Object.keys(value).length !== expected.length ||
    !expected.every((field) => Object.hasOwn(value, field))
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
      (feature) => typeof feature === 'string' && FEATURE.test(feature)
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
    Object.keys(value).length !== 1 ||
    typeof value.licenseKey !== 'string'
  ) {
    return false
  }

  const token = value.licenseKey

  return (
    token.length >= 80 &&
    token.length <= 8192 &&
    /^MB1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)
  )
}