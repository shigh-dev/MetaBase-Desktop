// src/shared/contracts/registration.ts

export const REGISTRATION_METHODS = {
  STATUS: 'registration.status',
  CREATE: 'registration.create'
} as const

export const REGISTRATION_LIMITS = {
  code: 32,
  name: 120,
  username: 32,
  passwordMin: 12,
  passwordMax: 128,
  passwordMaxBytes: 512
} as const

export interface RegistrationRequest {
  organization: {
    code: string
    name: string
    legalName?: string
  }
  branch: {
    code: string
    name: string
  }
  administrator: {
    username: string
    password: string
  }
  device: {
    displayName: string
  }
}

export type RegistrationAvailability =
  | { state: 'OPEN' }
  | { state: 'CLOSED' }
  | { state: 'BLOCKED' }

export interface RegistrationResult {
  state: 'LICENSE_REQUIRED'
  tenantId: string
  legalEntityId: string
  branchId: string
  administratorUserId: string
  deviceId: string
  installationIdHash: string
  devicePublicKeyFingerprint: string
}

const CODE = /^[A-Z0-9][A-Z0-9_-]{1,31}$/
const USERNAME = /^[a-z][a-z0-9._-]{2,31}$/
const UNSAFE_TEXT = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/

function record(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    (
      Object.getPrototypeOf(value) === Object.prototype ||
      Object.getPrototypeOf(value) === null
    )
  )
}

function fields(
  value: Record<string, unknown>,
  required: readonly string[],
  optional: readonly string[] = []
): boolean {
  const allowed = new Set([...required, ...optional])

  return (
    required.every((key) => Object.hasOwn(value, key)) &&
    Object.keys(value).every((key) => allowed.has(key))
  )
}

function validName(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 2 &&
    value.length <= REGISTRATION_LIMITS.name &&
    value === value.trim() &&
    value === value.normalize('NFC') &&
    !UNSAFE_TEXT.test(value)
  )
}

function validCode(value: unknown): value is string {
  return typeof value === 'string' && CODE.test(value)
}

function validUsername(value: unknown): value is string {
  return typeof value === 'string' && USERNAME.test(value)
}

export function isRegistrationPassword(
  value: unknown
): value is string {
  if (
    typeof value !== 'string' ||
    value.length < REGISTRATION_LIMITS.passwordMin ||
    value.length > REGISTRATION_LIMITS.passwordMax ||
    UNSAFE_TEXT.test(value)
  ) {
    return false
  }

  return (
    new TextEncoder().encode(value).byteLength <=
    REGISTRATION_LIMITS.passwordMaxBytes
  )
}

export function isRegistrationRequest(
  value: unknown
): value is RegistrationRequest {
  if (
    !record(value) ||
    !fields(value, [
      'organization',
      'branch',
      'administrator',
      'device'
    ])
  ) {
    return false
  }

  const { organization, branch, administrator, device } = value

  if (
    !record(organization) ||
    !fields(organization, ['code', 'name'], ['legalName']) ||
    !validCode(organization.code) ||
    !validName(organization.name) ||
    (
      organization.legalName !== undefined &&
      !validName(organization.legalName)
    )
  ) {
    return false
  }

  if (
    !record(branch) ||
    !fields(branch, ['code', 'name']) ||
    !validCode(branch.code) ||
    !validName(branch.name)
  ) {
    return false
  }

  if (
    !record(administrator) ||
    !fields(administrator, ['username', 'password']) ||
    !validUsername(administrator.username) ||
    !isRegistrationPassword(administrator.password)
  ) {
    return false
  }

  if (
    !record(device) ||
    !fields(device, ['displayName']) ||
    !validName(device.displayName)
  ) {
    return false
  }

  return true
}