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
  rmSync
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
    public readonly code: 'INSTALLATION_RESET_REQUIRES_RECOVERY' | 'INSTALLATION_IDENTITY_MISMATCH'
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

export async function isEmptyInstallation(db: Db): Promise<boolean> {
  if ((await db.tenant.count()) || (await db.user.count())) return false
  const tables = await db.$queryRawUnsafe<Array<{ name: string }>>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT GLOB 'sqlite_*'"
  )
  const expected = new Set<string>(['_prisma_migrations', ...Object.values(Prisma.ModelName)])
  if (tables.length !== expected.size || tables.some(({ name }) => !expected.has(name)))
    return false
  const ordinary = [...expected].filter(
    (name) => !['_prisma_migrations', 'Unit', 'Currency'].includes(name)
  )
  for (let offset = 0; offset < ordinary.length; offset += 100) {
    const sql = ordinary
      .slice(offset, offset + 100)
      .map(
        (name) =>
          `SELECT 1 AS present WHERE EXISTS (SELECT 1 FROM "${name.replace(/"/g, '""')}" LIMIT 1)`
      )
      .join(' UNION ALL ')
    if ((await db.$queryRawUnsafe<Array<{ present: number }>>(sql + ' LIMIT 1')).length)
      return false
  }
  const units = await db.unit.findMany({ take: PRESET_UNITS.length + 1 })
  if (
    units.length > PRESET_UNITS.length ||
    units.some((unit) => {
      const preset = PRESET_UNITS.find((item) => item.code === unit.code)
      return !preset || !isValidStandardUnit(unit, preset)
    })
  )
    return false
  const currencies = await db.currency.findMany({ take: 3 })
  return (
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
}

async function verifyIdentity(db: Db, seal: RegistrationSeal, directory?: string): Promise<void> {
  const identity = await getExistingInstallationIdentity(directory)
  if (identity.deviceId !== seal.deviceId)
    throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH')
  const device = await db.device.findUnique({ where: { id: identity.deviceId } })
  if (
    !device ||
    device.tenantId !== seal.tenantId ||
    device.installationIdHash !== identity.installationIdHash ||
    device.publicKeyFingerprint !== identity.publicKeyFingerprint
  ) {
    throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH')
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
    throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH')
  }
}

// Existing development installations may use the previous shared vault.
// Import a verified matching identity once, leaving the old directory untouched.
async function adoptLegacyDevelopmentSecurity(db: Db, destination: string): Promise<void> {
  const legacy = getLegacySecurityDirectory()
  if (!statIfPresent(legacy)) throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH')
  assertSafeDirectory(legacy)
  const seal = await getRegistrationSeal(legacy)
  if (!seal) throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH')
  await verifyIdentity(db, seal, legacy)
  const vault = join(legacy, FILES[2])
  if (checkedFile(vault)) {
    if (!(await safeStorage.isAsyncEncryptionAvailable()))
      throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH')
    const value: unknown = JSON.parse(
      (await safeStorage.decryptStringAsync(readFileSync(vault))).result
    )
    if (
      typeof value !== 'object' ||
      value === null ||
      !('tenantId' in value) ||
      value.tenantId !== seal.tenantId ||
      !('deviceId' in value) ||
      value.deviceId !== seal.deviceId
    ) {
      throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH')
    }
  }
  const temporary = join(dirname(destination), `import-${randomUUID()}`)
  mkdirSync(temporary, { mode: 0o700 })
  try {
    for (const file of FILES) {
      const source = join(legacy, file)
      if (checkedFile(source)) copyFileSync(source, join(temporary, file), constants.COPYFILE_EXCL)
      else if (file !== FILES[2]) throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH')
    }
    // Verify the copied files before publication as well.
    const copiedSeal = await getRegistrationSeal(temporary)
    if (
      !copiedSeal ||
      copiedSeal.tenantId !== seal.tenantId ||
      copiedSeal.deviceId !== seal.deviceId
    ) {
      throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH')
    }
    await verifyIdentity(db, copiedSeal, temporary)
    renameSync(temporary, destination)
  } finally {
    rmSync(temporary, { recursive: true, force: true })
  }
}

async function recoverRegistration(db: Db): Promise<void> {
  const intent = await readRegistrationIntent()
  const seal = await getRegistrationSeal()
  if (seal) {
    if (intent && (seal.tenantId !== intent.tenantId || seal.deviceId !== intent.deviceId)) {
      throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH')
    }
    if (intent) {
      await verifyIdentity(db, seal)
      clearRegistrationIntent()
    }
    return
  }
  if (!intent) throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH')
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
    throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH')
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

export async function initializeInstallationState(db: PrismaClient): Promise<void> {
  if (process.platform !== 'win32')
    throw new InstallationStateError('INSTALLATION_IDENTITY_MISMATCH')
  const empty = await db.$transaction((tx) => isEmptyInstallation(tx))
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
    if (!statIfPresent(directory)) await adoptLegacyDevelopmentSecurity(db, directory)
  } else {
    ensureDirectory(directory)
    if (empty) {
      if (checkedFile(join(directory, FILES[1])) || checkedFile(join(directory, FILES[2]))) {
        throw new InstallationStateError('INSTALLATION_RESET_REQUIRES_RECOVERY')
      }

      return
    }
  }
  await recoverCommittedRegistration(db)
}
