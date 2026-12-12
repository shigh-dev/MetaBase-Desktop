// src/main/database/installation-state.ts

import { app, safeStorage } from 'electron'
import { randomUUID } from 'node:crypto'
import {
  copyFileSync,
  constants,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  rmdirSync
} from 'node:fs'
import { dirname, join } from 'node:path'
import { Prisma } from '../../../generated/prisma/client'
import type { PrismaClient } from '../../../generated/prisma/client'
import { PRESET_UNITS } from '../../shared/contracts/product-presets'
import { isValidStandardUnit } from './standard-units'
import {
  assertSafeDirectory,
  getDevelopmentSecurityRoot,
  getLegacySecurityDirectory,
  getSecurityDirectory
} from './paths'
import {
  clearRegistrationIntent,
  getExistingInstallationIdentity,
  getRegistrationSeal,
  readRegistrationIntent,
  sealRegistration
} from '../modules/registration/registration.security'
import type { RegistrationSeal } from '../modules/registration/registration.security'

type Db = Prisma.TransactionClient

export class InstallationStateError extends Error {
  constructor(
    public readonly code: 'INSTALLATION_RESET_REQUIRES_RECOVERY' | 'INSTALLATION_IDENTITY_MISMATCH',
    public readonly diagnostic: string = 'UNSPECIFIED'
  ) {
    super(code)
    this.name = 'InstallationStateError'
  }
}

function statIfPresent(path: string): ReturnType<typeof lstatSync> | null {
  try {
    return lstatSync(path)
  } catch (error: unknown) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT')
      return null
    throw error
  }
}

function ensureDirectory(path: string): void {
  mkdirSync(path, { recursive: true, mode: 0o700 })
  assertSafeDirectory(path)
}

const FILES = [
  'installation-device.json',
  'registration-complete.dat',
  'license-activation.dat'
] as const

function checkedFile(path: string): boolean {
  const entry = statIfPresent(path)
  if (!entry) return false
  if (!entry.isFile() || entry.isSymbolicLink() || entry.size < 1 || entry.size > 32_768) {
    throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH')
  }
  return true
}

export async function isEmptyInstallation(db: Db, diagnose = false): Promise<boolean> {
  const nonempty = (reason: string): false => {
    if (diagnose) console.info('[MetaBase] Database classification:', { reason })
    return false
  }
  // Registration status needs existence, not an exhaustive row count.
  const tenants = diagnose ? await db.tenant.count()
    : Number(Boolean(await db.tenant.findFirst({ select: { id: true } })))
  const users = diagnose ? await db.user.count()
    : tenants ? 0 : Number(Boolean(await db.user.findFirst({ select: { id: true } })))
  if (tenants || users) {
    if (diagnose) console.info('[MetaBase] Database registration rows:', { tenants, users })
    return nonempty('TENANT_OR_USER_PRESENT')
  }
  const tables = await db.$queryRawUnsafe<Array<{ name: string }>>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT GLOB 'sqlite_*'"
  )
  const expected = new Set<string>(['_prisma_migrations', ...Object.values(Prisma.ModelName)])
  if (tables.length !== expected.size || tables.some(({ name }) => !expected.has(name))) {
    if (diagnose) {
      const actual = new Set(tables.map(({ name }) => name))
      console.info('[MetaBase] Database schema comparison:', {
        actualCount: actual.size,
        expectedCount: expected.size,
        missingModels: [...expected].filter((name) => !actual.has(name)),
        unexpectedTableCount: tables.filter(({ name }) => !expected.has(name)).length
      })
    }
    return nonempty('SCHEMA_TABLE_SET_MISMATCH')
  }
  const ordinary = [...expected].filter(
    (name) => !['_prisma_migrations', 'Unit', 'Currency'].includes(name)
  )
  for (let offset = 0; offset < ordinary.length; offset += 100) {
    const batch = ordinary.slice(offset, offset + 100)
    // Return only numeric indexes into the validated model list; no row data.
    const sql = batch.map((name, index) =>
      `SELECT ${index} AS modelIndex WHERE EXISTS (SELECT 1 FROM "${name.replace(/"/g, '""')}" LIMIT 1)`
    ).join(' UNION ALL ')
    const occupied = await db.$queryRawUnsafe<Array<{ modelIndex: number | bigint }>>(
      sql + (diagnose ? '' : ' LIMIT 1')
    )
    if (occupied.length) {
      if (diagnose) console.info('[MetaBase] Database occupied models:', {
        models: occupied.map(row => batch[Number(row.modelIndex)])
      })
      return nonempty('NON_PRESET_ROWS_PRESENT')
    }
  }
  const units = await db.unit.findMany({ take: PRESET_UNITS.length + 1 })
  if (
    units.length > PRESET_UNITS.length ||
    units.some((unit) => {
      const preset = PRESET_UNITS.find((item) => item.code === unit.code)
      return !preset || !isValidStandardUnit(unit, preset)
    })
  )
    return nonempty('NON_STANDARD_UNIT_PRESENT')
  const currencies = await db.currency.findMany({ take: 3 })
  const empty = (
    currencies.length <= 2 &&
    currencies.every(
      (row) =>
        ['AFN', 'USD'].includes(row.code) &&
        row.status === 'ACTIVE' &&
        row.isIso4217 &&
        !row.isCustom &&
        row.minorUnits === 2
    )
  )
  return empty || nonempty('NON_STANDARD_CURRENCY_PRESENT')
}

async function verifyIdentity(db: Db, seal: RegistrationSeal, directory?: string): Promise<void> {
  const identity = await getExistingInstallationIdentity(directory).catch(() => {
    throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH', 'DEVICE_IDENTITY_READ_OR_DECRYPT_FAILED')
  })
  if (identity.deviceId !== seal.deviceId)
    throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH', 'SEAL_DEVICE_MISMATCH')
  const device = await db.device.findUnique({ where: { id: identity.deviceId } })
  if (
    !device ||
    device.tenantId !== seal.tenantId ||
    device.installationIdHash !== identity.installationIdHash ||
    device.publicKeyFingerprint !== identity.publicKeyFingerprint
  ) {
    throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH', 'DATABASE_DEVICE_MISMATCH')
  }
  const credential = await db.deviceCredential.findFirst({
    where: {
      tenantId: seal.tenantId,
      deviceId: device.id,
      credentialVersion: device.activeCredentialVersion,
      purpose: 'AUTHENTICATION',
      keyAlgorithm: 'ED25519',
      status: 'ACTIVE'
    },
    select: { publicKey: true, publicKeyFingerprint: true, proofOfPossessionVerifiedAt: true }
  })
  if (
    !credential?.proofOfPossessionVerifiedAt ||
    credential.publicKey !== identity.publicKeyPem ||
    credential.publicKeyFingerprint !== identity.publicKeyFingerprint
  ) {
    throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH', 'DATABASE_CREDENTIAL_MISMATCH')
  }
}

// Search only existing active development vaults for this Windows user,
// plus the legacy location already supported by previous versions.
// Never import retired vaults or replace a non-empty active vault.
async function validateVault(db: Db, directory: string): Promise<RegistrationSeal> {
  assertSafeDirectory(directory)
  if (!checkedFile(join(directory, FILES[0])) || !checkedFile(join(directory, FILES[1]))) {
    throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH', 'VAULT_INCOMPLETE')
  }
  const seal = await getRegistrationSeal(directory)
  if (!seal) throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH', 'SEAL_MISSING')
  await verifyIdentity(db, seal, directory)
  // Do not adopt a partially committed registration or drop its intent.
  if (checkedFile(join(directory, 'registration-pending.dat'))) {
    throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH', 'VAULT_PENDING_REGISTRATION')
  }
  const vault = join(directory, FILES[2])
  if (checkedFile(vault)) {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) {
      throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH', 'VAULT_ENCRYPTION_UNAVAILABLE')
    }
    const value: unknown = JSON.parse(
      (await safeStorage.decryptStringAsync(readFileSync(vault))).result
    )
    if (
      typeof value !== 'object' || value === null ||
      !('tenantId' in value) || value.tenantId !== seal.tenantId ||
      !('deviceId' in value) || value.deviceId !== seal.deviceId
    ) {
      throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH', 'VAULT_LICENSE_IDENTITY_MISMATCH')
    }
  }
  return seal
}

function sameVaultFiles(first: string, second: string): boolean {
  return FILES.every((file) => {
    const a = join(first, file)
    const b = join(second, file)
    const presentA = checkedFile(a)
    const presentB = checkedFile(b)
    return presentA === presentB && (!presentA || readFileSync(a).equals(readFileSync(b)))
  })
}

async function adoptDevelopmentSecurity(db: Db, destination: string): Promise<void> {
  const root = getDevelopmentSecurityRoot()
  const parent = dirname(root)
  assertSafeDirectory(parent)
  const candidates: string[] = []
  // Diagnostic inventory only. Retired vaults are never adopted or decrypted.
  let scopeCount = 0
  let retiredCount = 0
  let inventoryReadFailures = 0
  for (const entry of readdirSync(parent, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.isSymbolicLink() || !/^[a-f0-9]{64}$/.test(entry.name)) continue
    const scope = join(parent, entry.name)
    scopeCount++
    try {
      assertSafeDirectory(scope)
      retiredCount += readdirSync(scope, { withFileTypes: true }).filter(
        (item) => item.isDirectory() && !item.isSymbolicLink() && item.name.startsWith('retired-')
      ).length
    } catch {
      inventoryReadFailures++
    }
    if (scope === root) continue
    assertSafeDirectory(scope)
    const active = join(scope, 'active')
    if (statIfPresent(active)) candidates.push(active)
  }
  const legacy = getLegacySecurityDirectory()
  const legacyPresent = Boolean(statIfPresent(legacy))
  if (legacyPresent) candidates.push(legacy)
  console.info('[MetaBase] Security recovery inventory:', {
    scopeCount, candidateCount: candidates.length, legacyPresent, retiredCount, inventoryReadFailures
  })

  const matches: Array<{ directory: string; seal: RegistrationSeal }> = []
  for (const [index, directory] of candidates.entries()) {
    try {
      matches.push({ directory, seal: await validateVault(db, directory) })
    } catch (error: unknown) {
      // An unrelated, unreadable or mismatched candidate is never adopted.
      console.info('[MetaBase] Security recovery candidate rejected:', {
        candidate: index + 1,
        source: directory === legacy ? 'LEGACY' : 'DEVELOPMENT_ACTIVE',
        reason: error instanceof InstallationStateError ? error.diagnostic : 'VAULT_READ_OR_DECRYPT_FAILED'
      })
    }
  }
  console.info('[MetaBase] Security recovery result:', {
    candidateCount: candidates.length, matchingCount: matches.length
  })
  const match = matches[0]
  if (!match) {
    throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH', 'NO_MATCHING_SECURITY_VAULT')
  }
  if (matches.some((other) => !sameVaultFiles(match.directory, other.directory))) {
    throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH', 'AMBIGUOUS_SECURITY_VAULTS')
  }

  const temporary = join(root, `import-${randomUUID()}`)
  mkdirSync(temporary, { mode: 0o700 })
  try {
    for (const file of FILES) {
      const source = join(match.directory, file)
      if (checkedFile(source)) copyFileSync(source, join(temporary, file), constants.COPYFILE_EXCL)
      else if (file !== FILES[2]) throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH', 'VAULT_INCOMPLETE')
    }
    const copiedSeal = await validateVault(db, temporary)
    if (copiedSeal.tenantId !== match.seal.tenantId || copiedSeal.deviceId !== match.seal.deviceId ||
        !sameVaultFiles(match.directory, temporary)) {
      throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH', 'VAULT_COPY_VERIFICATION_FAILED')
    }
    if (statIfPresent(destination)) {
      assertSafeDirectory(destination)
      if (readdirSync(destination).length !== 0) {
        throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH', 'DESTINATION_VAULT_NOT_EMPTY')
      }
      rmdirSync(destination)
    }
    renameSync(temporary, destination)
    console.info('[MetaBase] Verified development security restored from matching vault.')
  } finally {
    rmSync(temporary, { recursive: true, force: true })
  }
}

async function recoverRegistration(db: Db): Promise<void> {
  const intent = await readRegistrationIntent().catch(() => {
    throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH', 'REGISTRATION_INTENT_READ_OR_DECRYPT_FAILED')
  })
  const seal = await getRegistrationSeal().catch(() => {
    throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH', 'REGISTRATION_SEAL_READ_OR_DECRYPT_FAILED')
  })
  if (seal) {
    if (intent && (seal.tenantId !== intent.tenantId || seal.deviceId !== intent.deviceId)) {
      throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH', 'SEAL_INTENT_MISMATCH')
    }
    await verifyIdentity(db, seal)
    if (intent) clearRegistrationIntent()
    return
  }
  if (!intent) throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH', 'REGISTRATION_SEAL_AND_INTENT_MISSING')
  await verifyIdentity(db, intent)
  const [tenant, owner, event] = await Promise.all([
    db.tenant.findUnique({ where: { id: intent.tenantId }, select: { status: true } }),
    db.userMembership.findFirst({
      where: {
        tenantId: intent.tenantId,
        userId: intent.administratorId,
        status: 'ACTIVE',
        user: { is: { status: 'ACTIVE', credential: { is: { status: 'ACTIVE' } } } },
        roleAssignments: {
          some: {
            status: 'ACTIVE',
            scope: 'TENANT',
            targetKey: `TENANT:${intent.tenantId}`,
            role: {
              is: { code: 'OWNER', kind: 'TENANT', isSystemProtected: true, status: 'ACTIVE' }
            }
          }
        }
      },
      select: { id: true }
    }),
    db.auditEvent.findFirst({
      where: {
        tenantId: intent.tenantId,
        actionCode: 'REGISTRATION_COMPLETED',
        actorUserId: intent.administratorId,
        actorDeviceId: intent.deviceId,
        resourceId: intent.tenantId,
        outcome: 'SUCCESS'
      },
      select: { id: true }
    })
  ])
  if (tenant?.status !== 'ACTIVE' || !owner || !event) {
    throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH', 'REGISTRATION_COMMIT_PROOF_MISSING')
  }
  await sealRegistration(intent.tenantId, intent.deviceId)
  clearRegistrationIntent()
  console.info('[MetaBase] Completed interrupted registration seal.')
}

let recoveringRegistration: Promise<void> | null = null

export async function recoverCommittedRegistration(db: Db): Promise<void> {
  if (!recoveringRegistration) {
    const operation = recoverRegistration(db).finally(() => {
      if (recoveringRegistration === operation) recoveringRegistration = null
    })
    recoveringRegistration = operation
  }
  return recoveringRegistration
}

async function reconcileInstallationState(db: PrismaClient): Promise<void> {
  if (process.platform !== 'win32')
    throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH', 'UNSUPPORTED_PLATFORM')
  console.info('[MetaBase] Installation diagnostic revision: STARTUP-RECOVERY-03-DIAGNOSTIC-P2')
  const empty = await db.$transaction((tx) => isEmptyInstallation(tx, true))
  console.info('[MetaBase] Installation startup:', { mode: app.isPackaged ? 'PRODUCTION' : 'DEVELOPMENT', database: empty ? 'EMPTY' : 'NONEMPTY' })
  const directory = getSecurityDirectory()
  if (!app.isPackaged) {
    const root = getDevelopmentSecurityRoot()
    ensureDirectory(app.getPath('userData'))
    ensureDirectory(dirname(root))
    ensureDirectory(root)
    if (statIfPresent(directory)) assertSafeDirectory(directory)
    if (empty) {
      if (statIfPresent(directory) && readdirSync(directory).length > 0) {

        renameSync(directory, join(root, `retired-${randomUUID()}`))
        console.info(
          '[MetaBase] Empty development database detected; retired previous development security.'
        )
      }
      ensureDirectory(directory)
      return
    }
    const activePresent = Boolean(statIfPresent(directory))
    const activeEntries = activePresent ? readdirSync(directory).length : 0
    console.info('[MetaBase] Current security vault:', { activePresent, activeEntries })
    if (!activePresent || activeEntries === 0) {
      await adoptDevelopmentSecurity(db, directory)
    }
  } else {
    ensureDirectory(directory)
    if (empty) {
      if (checkedFile(join(directory, FILES[1])) || checkedFile(join(directory, FILES[2]))) {
        throw new InstallationStateError('INSTALLATION_RESET_REQUIRES_RECOVERY', 'PRODUCTION_RESET_WITH_EXISTING_SECURITY')
      }

      return
    }
  }
  await recoverCommittedRegistration(db)
}

// Log only diagnostic categories, never identifiers, paths, keys or license contents.
export async function initializeInstallationState(db: PrismaClient): Promise<void> {
  try {
    await reconcileInstallationState(db)
  } catch (error: unknown) {
    console.error('[MetaBase] Installation reconciliation failed:', {
      reason: error instanceof InstallationStateError ? error.diagnostic : 'SECURITY_STORAGE_OR_DATABASE_ERROR',
      name: error instanceof Error ? error.name : 'Unknown'
    })
    throw error
  }
}
