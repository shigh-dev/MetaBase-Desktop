// src/main/modules/license/license.module.ts

import { app } from 'electron'
import {
  createPublicKey,
  randomUUID,
  verify
} from 'node:crypto'
import {
  lstatSync,
  mkdirSync,
  renameSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'

import {
  LICENSE_METHODS,
  LICENSE_REQUEST_SIGNING_DOMAIN,
  canonicalLicenseIssuanceRequestV1,
  isLicenseActivationRequest,
  isLicenseIssuanceRequestV1
} from '../../../shared/contracts/license'
import type {
  LicenseIssuanceRequestV1,
  UnsignedLicenseIssuanceRequestV1
} from '../../../shared/contracts/license'

import { connectDatabase } from '../../database/client'
import {
  defineRpcOperation,
  RpcFault
} from '../../platform/ipc/rpc-router'
import {
  defineBackendModule
} from '../../platform/modules/registry'

import {
  getExistingInstallationIdentity,
  getRegistrationSeal,
  signInstallationProof
} from '../registration/registration.security'

import {
  licenseService,
  LicenseFault
} from './license.service'

const REQUEST_DIRECTORY = 'MetaBase'
const REQUEST_FILENAME = 'activation-request.json'

function isEmptyPayload(
  value: unknown
): value is null {
  return value === null
}

function mapLicenseError(error: unknown): never {
  if (error instanceof LicenseFault) {
    switch (error.state) {
      case 'REQUIRED':
      case 'EXPIRED':
      case 'INVALID':
        throw new RpcFault('INVALID_PAYLOAD')

      case 'DEVICE_MISMATCH':
      case 'TENANT_MISMATCH':
      case 'CLOCK_UNTRUSTED':
      case 'REVOKED':
      case 'BLOCKED':
        throw new RpcFault('ACCESS_DENIED')

      default:
        throw new RpcFault('UNAVAILABLE')
    }
  }

  console.error('[MetaBase] License operation failed:', {
    name: error instanceof Error
      ? error.name
      : 'Unknown'
  })

  throw new RpcFault('UNAVAILABLE')
}

function persistPublicRequest(
  request: LicenseIssuanceRequestV1
): void {
  if (
    process.platform !== 'win32' ||
    !app.isReady()
  ) {
    throw new LicenseFault('BLOCKED')
  }

  const directory = join(
    app.getPath('appData'),
    REQUEST_DIRECTORY
  )

  const destination = join(
    directory,
    REQUEST_FILENAME
  )

  const temporary = join(
    directory,
    `activation-request.${randomUUID()}.tmp`
  )

  try {
    mkdirSync(directory, {
      recursive: true,
      mode: 0o700
    })

    const directoryEntry = lstatSync(directory)

    if (
      !directoryEntry.isDirectory() ||
      directoryEntry.isSymbolicLink()
    ) {
      throw new LicenseFault('BLOCKED')
    }

    try {
      const previous = lstatSync(destination)

      if (
        !previous.isFile() ||
        previous.isSymbolicLink()
      ) {
        throw new LicenseFault('BLOCKED')
      }
    } catch (error: unknown) {
      if (
        !(error instanceof Error) ||
        !('code' in error) ||
        error.code !== 'ENOENT'
      ) {
        throw error
      }
    }

    writeFileSync(
      temporary,
      JSON.stringify(request, null, 2),
      {
        encoding: 'utf8',
        flag: 'wx',
        mode: 0o600
      }
    )

    renameSync(temporary, destination)
  } catch {
    throw new LicenseFault('BLOCKED')
  } finally {
    try {
      unlinkSync(temporary)
    } catch (error: unknown) {
      if (
        !(error instanceof Error) ||
        !('code' in error) ||
        error.code !== 'ENOENT'
      ) {
        console.error(
          '[MetaBase] Activation request cleanup failed'
        )
      }
    }
  }
}

async function createIssuanceRequest():
Promise<LicenseIssuanceRequestV1> {
  try {
    const prisma = await connectDatabase()
    const seal = await getRegistrationSeal()
    if (!seal) throw new LicenseFault('BLOCKED')

    const tenants = await prisma.tenant.findMany({
      take: 2,
      select: {
        id: true,
        status: true
      }
    })

    if (
      tenants.length !== 1 ||
      tenants[0].status !== 'ACTIVE' ||
      tenants[0].id !== seal.tenantId
    ) {
      throw new LicenseFault('BLOCKED')
    }

    const identity =
      await getExistingInstallationIdentity()
    if (identity.deviceId !== seal.deviceId) throw new LicenseFault('DEVICE_MISMATCH')

    const device = await prisma.device.findUnique({
      where: {
        id: identity.deviceId
      },
      select: {
        id: true,
        tenantId: true,
        status: true,
        trustStatus: true,
        installationIdHash: true,
        publicKeyFingerprint: true,
        activeCredentialVersion: true,
        requiresReauthentication: true
      }
    })

    if (
      !device ||
      device.tenantId !== tenants[0].id ||
      device.installationIdHash !==
        identity.installationIdHash ||
      device.publicKeyFingerprint !==
        identity.publicKeyFingerprint
    ) {
      throw new LicenseFault('DEVICE_MISMATCH')
    }

    if (
      device.status !== 'ACTIVE' ||
      device.trustStatus !== 'VERIFIED' ||
      device.requiresReauthentication ||
      device.activeCredentialVersion < 1
    ) {
      throw new LicenseFault('BLOCKED')
    }

    const credential =
      await prisma.deviceCredential.findFirst({
        where: {
          tenantId: device.tenantId,
          deviceId: device.id,
          credentialVersion:
            device.activeCredentialVersion,
          purpose: 'AUTHENTICATION',
          status: 'ACTIVE',
          keyAlgorithm: 'ED25519'
        },
        select: {
          publicKey: true,
          publicKeyFingerprint: true,
          proofOfPossessionVerifiedAt: true,
          validFrom: true,
          expiresAt: true
        }
      })

    const now = new Date()

    if (
      !credential ||
      !credential.proofOfPossessionVerifiedAt ||
      credential.validFrom > now ||
      (
        credential.expiresAt !== null &&
        credential.expiresAt <= now
      ) ||
      credential.publicKey !== identity.publicKeyPem ||
      credential.publicKeyFingerprint !==
        identity.publicKeyFingerprint
    ) {
      throw new LicenseFault('DEVICE_MISMATCH')
    }

    const unsigned: UnsignedLicenseIssuanceRequestV1 = {
      version: 1,
      requestId: randomUUID(),
      tenantId: tenants[0].id,
      installationIdHash:
        identity.installationIdHash,
      devicePublicKeyFingerprint:
        identity.publicKeyFingerprint,
      devicePublicKeyPem:
        identity.publicKeyPem,
      createdAt: now.toISOString()
    }

    const signingBytes = Buffer.concat([
      Buffer.from(
        LICENSE_REQUEST_SIGNING_DOMAIN,
        'utf8'
      ),
      Buffer.from(
        canonicalLicenseIssuanceRequestV1(unsigned),
        'utf8'
      )
    ])

    const signature =
      await signInstallationProof(signingBytes)

    const publicKey = createPublicKey(
      identity.publicKeyPem
    )

    if (
      publicKey.asymmetricKeyType !== 'ed25519' ||
      signature.length !== 64 ||
      !verify(
        null,
        signingBytes,
        publicKey,
        signature
      )
    ) {
      throw new LicenseFault('DEVICE_MISMATCH')
    }

    const request: LicenseIssuanceRequestV1 = {
      ...unsigned,
      proof: signature.toString('base64url')
    }

    if (!isLicenseIssuanceRequestV1(request)) {
      throw new LicenseFault('BLOCKED')
    }

    persistPublicRequest(request)

    return request
  } catch (error: unknown) {
    if (error instanceof LicenseFault) {
      throw error
    }

    throw new LicenseFault('BLOCKED')
  }
}

export default defineBackendModule({
  id: 'license',

  operations: [
    defineRpcOperation({
      method: LICENSE_METHODS.STATUS,
      access: 'public',
      validate: isEmptyPayload,
      handle: async () =>
        licenseService.getStatus()
    }),

    defineRpcOperation({
      method: LICENSE_METHODS.REQUEST,
      access: 'public',
      validate: isEmptyPayload,
      handle: async () => {
        try {
          return await createIssuanceRequest()
        } catch (error: unknown) {
          return mapLicenseError(error)
        }
      }
    }),

    defineRpcOperation({
      method: LICENSE_METHODS.ACTIVATE,
      access: 'public',
      validate: isLicenseActivationRequest,
      handle: async (_context, payload) => {
        try {
          return await licenseService.activate(payload)
        } catch (error: unknown) {
          return mapLicenseError(error)
        }
      }
    })
  ]
})