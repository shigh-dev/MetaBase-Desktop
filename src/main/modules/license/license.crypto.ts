// src/main/modules/license/license.crypto.ts

import {
  createPublicKey,
  verify
} from 'node:crypto'

import {
  LICENSE_PREFIX,
  isLicenseActivationRequest,
  isLicenseClaimsV1
} from '../../../shared/contracts/license'

import type {
  LicenseClaimsV1,
  LicenseStatus
} from '../../../shared/contracts/license'

type LicenseFailureState = Exclude<
  LicenseStatus,
  'ACTIVE'
>

export class LicenseSignatureError extends Error {
  constructor(
    public readonly state: LicenseFailureState
  ) {
    super(state)
    this.name = 'LicenseSignatureError'
  }
}

const SIGNING_DOMAIN = Buffer.from(
  'MetaBase-License-V1\0',
  'utf8'
)

const TRUSTED_ISSUER_PUBLIC_KEYS: Readonly<
  Record<string, string>
> = Object.freeze({
  'metabase-owner-p256-2026': [
    '-----BEGIN PUBLIC KEY-----',
    'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEmCVYK6mVKyZ2f3c+f+hVUsOdw8WE',
    'AHOtOPV910mMa0i+eiC7Z6b8mkVy+Vdhrq/LLpXM17/FZzDybeP1vjItjQ==',
    '-----END PUBLIC KEY-----',
    ''
  ].join('\n')
})

const REVOKED_LICENSE_IDS: ReadonlySet<string> =
  new Set()

export function assertLicenseNotRevoked(licenseId: string): void {
  if (REVOKED_LICENSE_IDS.has(licenseId)) throw new LicenseSignatureError('REVOKED')
}

function decodeBase64Url(
  value: string,
  maxBytes: number
): Buffer {
  if (
    value.length === 0 ||
    value.length > Math.ceil(maxBytes * 4 / 3) + 4 ||
    !/^[A-Za-z0-9_-]+$/.test(value)
  ) {
    throw new LicenseSignatureError('INVALID')
  }

  const decoded = Buffer.from(
    value,
    'base64url'
  )

  if (
    decoded.length === 0 ||
    decoded.length > maxBytes ||
    decoded.toString('base64url') !== value
  ) {
    throw new LicenseSignatureError('INVALID')
  }

  return decoded
}

export function canonicalLicenseClaims(
  claims: LicenseClaimsV1
): string {
  return JSON.stringify({
    version: claims.version,
    licenseId: claims.licenseId,
    keyId: claims.keyId,
    tenantId: claims.tenantId,
    installationIdHash: claims.installationIdHash,
    devicePublicKeyFingerprint:
      claims.devicePublicKeyFingerprint,
    edition: claims.edition,
    features: claims.features,
    maxUsers: claims.maxUsers,
    maxDevices: claims.maxDevices,
    issuedAt: claims.issuedAt,
    notBefore: claims.notBefore,
    expiresAt: claims.expiresAt
  })
}

export function verifyLicenseSignature(
  licenseKey: string
): LicenseClaimsV1 {
  if (
    !isLicenseActivationRequest({
      licenseKey
    })
  ) {
    throw new LicenseSignatureError('INVALID')
  }

  const parts = licenseKey.split('.')

  if (
    parts.length !== 3 ||
    parts[0] !== LICENSE_PREFIX
  ) {
    throw new LicenseSignatureError('INVALID')
  }

  const payloadBytes = decodeBase64Url(
    parts[1],
    6144
  )

  const signature = decodeBase64Url(
    parts[2],
    64
  )

  if (signature.length !== 64) {
    throw new LicenseSignatureError('INVALID')
  }

  let payloadText: string
  let payload: unknown

  try {
    payloadText = new TextDecoder(
      'utf-8',
      { fatal: true }
    ).decode(payloadBytes)

    payload = JSON.parse(payloadText)
  } catch {
    throw new LicenseSignatureError('INVALID')
  }

  if (!isLicenseClaimsV1(payload)) {
    throw new LicenseSignatureError('INVALID')
  }

  if (
    canonicalLicenseClaims(payload) !== payloadText
  ) {
    throw new LicenseSignatureError('INVALID')
  }

  if (
    !Object.hasOwn(
      TRUSTED_ISSUER_PUBLIC_KEYS,
      payload.keyId
    )
  ) {
    throw new LicenseSignatureError('BLOCKED')
  }

  const pem =
    TRUSTED_ISSUER_PUBLIC_KEYS[payload.keyId]

  let valid = false

  try {
    const publicKey = createPublicKey(pem)

    if (
      publicKey.asymmetricKeyType !== 'ec' ||
      publicKey.asymmetricKeyDetails?.namedCurve !==
        'prime256v1'
    ) {
      throw new LicenseSignatureError('BLOCKED')
    }

    const signedMessage = Buffer.concat([
      SIGNING_DOMAIN,
      payloadBytes
    ])

    valid = verify(
      'sha256',
      signedMessage,
      {
        key: publicKey,
        dsaEncoding: 'ieee-p1363'
      },
      signature
    )
  } catch (error: unknown) {
    if (
      error instanceof LicenseSignatureError
    ) {
      throw error
    }

    throw new LicenseSignatureError('BLOCKED')
  }

  if (!valid) {
    throw new LicenseSignatureError('INVALID')
  }

  assertLicenseNotRevoked(payload.licenseId)

  return payload
}