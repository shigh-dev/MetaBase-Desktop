// src/main/modules/license/license.service.ts

import { app, safeStorage } from 'electron'
import {
  lstatSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { connectDatabase } from '../../database/client'
import { getSecurityDirectory } from '../../database/paths'
import {
  getExistingInstallationIdentity,
  getRegistrationSeal
} from '../registration/registration.security'
import type {
  LicenseActivationRequest,
  LicenseActivationResult,
  LicenseClaimsV1,
  LicenseStatus,
  LicenseStatusResult
} from '../../../shared/contracts/license'
import { isLicenseActivationRequest } from '../../../shared/contracts/license'
import {
  LicenseSignatureError
} from './license.crypto'
import { claimsForInstallation } from './license.activation-v2'

type FailureState = Exclude<LicenseStatus, 'ACTIVE'>
type Database = Awaited<ReturnType<typeof connectDatabase>>

interface InstallationContext {
  prisma: Database
  tenantId: string
  deviceId: string
  installationIdHash: string
  devicePublicKeyFingerprint: string
}

interface StoredLicense {
  version: 1
  tenantId: string
  deviceId: string
  licenseKey: string
  lastObservedAt: string
}

interface LoadedLicense {
  value: StoredLicense
  reencrypt: boolean
}

const VAULT_NAME = 'license-activation.dat'
const MAX_VAULT_BYTES = 32_768
const CLOCK_TOLERANCE_MS = 120_000
const WATERMARK_INTERVAL_MS = 30_000

function isMissingFile(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ENOENT'
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  )
}

export class LicenseFault extends Error {
  constructor(public readonly state: FailureState) {
    super(state)
    this.name = 'LicenseFault'
  }
}

export class LicenseService {
  private queue: Promise<void> = Promise.resolve()
  private lastObservedInProcess = 0

  private async exclusive<T>(
    action: () => Promise<T>
  ): Promise<T> {
    const previous = this.queue

    let release!: () => void

    this.queue = new Promise<void>((resolve) => {
      release = resolve
    })

    await previous

    try {
      return await action()
    } finally {
      release()
    }
  }

  private vaultPath(): string {
    if (!app.isReady() || process.platform !== 'win32') {
      throw new LicenseFault('BLOCKED')
    }

    const directory = getSecurityDirectory()

    try {
      const entry = lstatSync(directory)

      if (!entry.isDirectory() || entry.isSymbolicLink()) {
        throw new LicenseFault('BLOCKED')
      }
    } catch {
      throw new LicenseFault('BLOCKED')
    }

    return join(directory, VAULT_NAME)
  }

  private async requireStorage(): Promise<void> {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) {
      throw new LicenseFault('BLOCKED')
    }
  }

  private parseStored(value: unknown): StoredLicense {
    if (
      !isRecord(value) ||
      Object.keys(value).length !== 5 ||
      value.version !== 1 ||
      typeof value.tenantId !== 'string' ||
      typeof value.deviceId !== 'string' ||
      typeof value.licenseKey !== 'string' ||
      typeof value.lastObservedAt !== 'string' ||
      value.licenseKey.length > 8192 ||
      !Number.isFinite(Date.parse(value.lastObservedAt))
    ) {
      throw new LicenseFault('BLOCKED')
    }

    return value as unknown as StoredLicense
  }

  private async readVault(): Promise<LoadedLicense | null> {
    const path = this.vaultPath()

    let entry: ReturnType<typeof lstatSync>

    try {
      entry = lstatSync(path)
    } catch (error: unknown) {
      if (isMissingFile(error)) return null
      throw new LicenseFault('BLOCKED')
    }

    if (
      !entry.isFile() ||
      entry.isSymbolicLink() ||
      entry.size < 1 ||
      entry.size > MAX_VAULT_BYTES
    ) {
      throw new LicenseFault('BLOCKED')
    }

    try {
      await this.requireStorage()

      const encrypted = readFileSync(path)
      const decrypted = await safeStorage.decryptStringAsync(encrypted)
      const parsed = this.parseStored(JSON.parse(decrypted.result))

      return {
        value: parsed,
        reencrypt: decrypted.shouldReEncrypt
      }
    } catch {
      throw new LicenseFault('BLOCKED')
    }
  }

  private async writeVault(value: StoredLicense): Promise<void> {
    const path = this.vaultPath()
    const temporaryPath = `${path}.${randomUUID()}.tmp`

    try {
      const existing = (() => {
        try {
          return lstatSync(path)
        } catch (error: unknown) {
          if (isMissingFile(error)) return null
          throw error
        }
      })()

      if (
        existing &&
        (!existing.isFile() || existing.isSymbolicLink())
      ) {
        throw new LicenseFault('BLOCKED')
      }

      await this.requireStorage()

      const encrypted = await safeStorage.encryptStringAsync(
        JSON.stringify(value)
      )

      if (
        encrypted.length === 0 ||
        encrypted.length > MAX_VAULT_BYTES
      ) {
        throw new LicenseFault('BLOCKED')
      }

      writeFileSync(temporaryPath, encrypted, {
        flag: 'wx',
        mode: 0o600
      })

      renameSync(temporaryPath, path)
    } catch {
      throw new LicenseFault('BLOCKED')
    } finally {
      try {
        unlinkSync(temporaryPath)
      } catch (error: unknown) {
        if (!isMissingFile(error)) {
          console.error('[MetaBase] License temporary-file cleanup failed')
        }
      }
    }
  }

  private async loadContext(): Promise<InstallationContext> {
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

    const identity = await getExistingInstallationIdentity()
    if (identity.deviceId !== seal.deviceId) throw new LicenseFault('DEVICE_MISMATCH')

    const device = await prisma.device.findUnique({
      where: { id: identity.deviceId },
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

    if (!device) {
      throw new LicenseFault('DEVICE_MISMATCH')
    }

    if (
      device.tenantId !== tenants[0].id ||
      device.installationIdHash !== identity.installationIdHash ||
      device.publicKeyFingerprint !== identity.publicKeyFingerprint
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

    const credential = await prisma.deviceCredential.findFirst({
      where: {
        tenantId: device.tenantId,
        deviceId: device.id,
        credentialVersion: device.activeCredentialVersion,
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

    return {
      prisma,
      tenantId: tenants[0].id,
      deviceId: device.id,
      installationIdHash: identity.installationIdHash,
      devicePublicKeyFingerprint:
        identity.publicKeyFingerprint
    }
  }

  private verifyClaims(
    claims: LicenseClaimsV1,
    context: InstallationContext,
    now: number
  ): void {
    if (claims.tenantId !== context.tenantId) {
      throw new LicenseFault('TENANT_MISMATCH')
    }

    if (
      claims.installationIdHash !== context.installationIdHash ||
      claims.devicePublicKeyFingerprint !==
        context.devicePublicKeyFingerprint
    ) {
      throw new LicenseFault('DEVICE_MISMATCH')
    }

    if (now < Date.parse(claims.notBefore)) {
      throw new LicenseFault('INVALID')
    }

    if (now >= Date.parse(claims.expiresAt)) {
      throw new LicenseFault('EXPIRED')
    }
  }

  private verifyClock(
    lastObservedAt: string | null,
    now: number
  ): void {
    const persisted = lastObservedAt
      ? Date.parse(lastObservedAt)
      : 0

    const reference = Math.max(
      persisted,
      this.lastObservedInProcess
    )

    if (now + CLOCK_TOLERANCE_MS < reference) {
      throw new LicenseFault('CLOCK_UNTRUSTED')
    }

    this.lastObservedInProcess = Math.max(reference, now)
  }

  private async verifySeats(
    context: InstallationContext,
    claims: LicenseClaimsV1
  ): Promise<void> {
    const [users, devices] = await Promise.all([
      context.prisma.userMembership.count({
        take: claims.maxUsers + 1,
        where: {
          tenantId: context.tenantId,
          status: 'ACTIVE'
        }
      }),
      context.prisma.device.count({
        take: claims.maxDevices + 1,
        where: {
          tenantId: context.tenantId,
          status: 'ACTIVE'
        }
      })
    ])

    if (
      users > claims.maxUsers ||
      devices > claims.maxDevices
    ) {
      throw new LicenseFault('BLOCKED')
    }
  }

  private async inspectActive(
    feature?: string
  ): Promise<{ claims: LicenseClaimsV1; deviceId: string }> {
    const context = await this.loadContext()
    const stored = await this.readVault()

    if (!stored) {
      throw new LicenseFault('REQUIRED')
    }

    if (
      stored.value.tenantId !== context.tenantId ||
      stored.value.deviceId !== context.deviceId
    ) {
      throw new LicenseFault('DEVICE_MISMATCH')
    }

    let claims: LicenseClaimsV1

    try {
      claims = claimsForInstallation(stored.value.licenseKey, context, true)
    } catch (error: unknown) {
      if (error instanceof LicenseSignatureError) {
        throw new LicenseFault(error.state)
      }

      throw new LicenseFault('BLOCKED')
    }

    const now = Date.now()

    this.verifyClock(stored.value.lastObservedAt, now)
    this.verifyClaims(claims, context, now)

    if (feature !== undefined) {
      const { isLicenseFeatureEntitled } = await import(
        '../../platform/authorization/feature.authorization'
      )

      if (!isLicenseFeatureEntitled(feature, claims.features)) {
        throw new LicenseFault('BLOCKED')
      }
    }

    await this.verifySeats(context, claims)

    const lastSaved = Date.parse(stored.value.lastObservedAt)

    if (
      stored.reencrypt ||
      now - lastSaved >= WATERMARK_INTERVAL_MS
    ) {
      await this.writeVault({
        ...stored.value,
        lastObservedAt: new Date(
          Math.max(lastSaved, now)
        ).toISOString()
      })
    }

    return { claims, deviceId: context.deviceId }
  }

  async getStatus(): Promise<LicenseStatusResult> {
    return this.exclusive(async () => {
      try {
        const { claims } = await this.inspectActive()

        return {
          state: 'ACTIVE',
          licenseId: claims.licenseId,
          expiresAt: claims.expiresAt
        }
      } catch (error: unknown) {
        if (error instanceof LicenseFault) {
          return { state: error.state }
        }

        console.error('[MetaBase] License inspection failed:', {
          name: error instanceof Error ? error.name : 'Unknown'
        })

        return { state: 'BLOCKED' }
      }
    })
  }

  async activate(
    request: LicenseActivationRequest
  ): Promise<LicenseActivationResult> {
    return this.exclusive(async () => {
      if (!isLicenseActivationRequest(request)) {
        throw new LicenseFault('INVALID')
      }

      const context = await this.loadContext()
      const previous = await this.readVault()
      const now = Date.now()

      if (previous) {
        if (
          previous.value.tenantId !== context.tenantId ||
          previous.value.deviceId !== context.deviceId
        ) {
          throw new LicenseFault('DEVICE_MISMATCH')
        }

        this.verifyClock(
          previous.value.lastObservedAt,
          now
        )
      } else {
        this.verifyClock(null, now)
      }

      let claims: LicenseClaimsV1

      try {
        claims = claimsForInstallation(request.licenseKey, context)
      } catch (error: unknown) {
        if (error instanceof LicenseSignatureError) {
          throw new LicenseFault(error.state)
        }

        throw new LicenseFault('BLOCKED')
      }

      this.verifyClaims(claims, context, now)
      await this.verifySeats(context, claims)

      await this.writeVault({
        version: 1,
        tenantId: context.tenantId,
        deviceId: context.deviceId,
        licenseKey: request.licenseKey,
        lastObservedAt: new Date(
          this.lastObservedInProcess
        ).toISOString()
      })

      return {
        state: 'ACTIVE',
        licenseId: claims.licenseId,
        expiresAt: claims.expiresAt
      }
    })
  }

  // Internal only. Do not expose the stored token to the renderer or IPC.
  async getActiveBackupAuthorization(): Promise<{claims:LicenseClaimsV1;deviceId:string;token:string}> {
    return this.exclusive(async () => {
      const active = await this.inspectActive()
      const stored = await this.readVault()
      if (!stored || stored.value.tenantId !== active.claims.tenantId || stored.value.deviceId !== active.deviceId) throw new LicenseFault('BLOCKED')
      const claims = claimsForInstallation(stored.value.licenseKey, active.claims, true)
      if (claims.licenseId !== active.claims.licenseId || claims.installationIdHash !== active.claims.installationIdHash || claims.devicePublicKeyFingerprint !== active.claims.devicePublicKeyFingerprint || JSON.stringify(claims) !== JSON.stringify(active.claims)) throw new LicenseFault('BLOCKED')
      return {...active,token:stored.value.licenseKey}
    })
  }

  async requireActiveLicense(feature?: string): Promise<LicenseClaimsV1> {
    const { claims } = await this.requireActiveLicenseWithDevice(feature)
    return claims
  }

  async requireActiveLicenseWithDevice(
    feature?: string
  ): Promise<{ claims: LicenseClaimsV1; deviceId: string }> {
    return this.exclusive(async () => {
      try {
        return await this.inspectActive(feature)
      } catch (error: unknown) {
        if (error instanceof LicenseFault) {
          throw error
        }

        throw new LicenseFault('BLOCKED')
      }
    })
  }
}

export const licenseService = new LicenseService()

export async function requireActiveLicense(
  feature?: string
): Promise<LicenseClaimsV1> {
  return licenseService.requireActiveLicense(feature)
}

export async function requireActiveLicenseWithDevice(
  feature?: string
): Promise<{ claims: LicenseClaimsV1; deviceId: string }> {
  return licenseService.requireActiveLicenseWithDevice(feature)
}
