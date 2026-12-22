// src/main/database/client.ts

import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3'
import { PrismaClient } from '../../../generated/prisma/client'
import { requireExistingDatabase } from './paths'
import { bootstrapDatabase } from './bootstrap'
import { initializeInstallationState } from './installation-state'
import { initializeStandardUnits } from './standard-units'
import { initializeStandardCurrencies } from './standard-currencies'

export type DatabaseStartupErrorCode =
  | 'DATABASE_INTEGRITY_FAILED'
  | 'DATABASE_MIGRATION_REQUIRED'
  | 'DATABASE_FOREIGN_KEYS_DISABLED'

export class DatabaseStartupError extends Error {
  constructor(public readonly code: DatabaseStartupErrorCode) {
    super(code)
    this.name = 'DatabaseStartupError'
  }
}

interface MigrationState {
  failed: number | bigint
  initialApplied: number | bigint
}

interface IntegrityResult {
  quick_check: string
}

interface ForeignKeyResult {
  foreign_keys: number | bigint
}

const INITIAL_MIGRATION = '20261114071448_initial_schema'

const REQUIRED_TABLES = [
  'Tenant',
  'LegalEntity',
  'Branch',
  'User',
  'UserCredential',
  'UserMembership',
  'Role',
  'Permission',
  'RolePermission',
  'RoleAssignment',
  'Device',
  'UserSession',
  'TenantSettings',
  'SecurityEvent',
  'AuditEvent'
] as const

let resetPending = false
export function fenceDatabaseForReset(): void { resetPending = true }

let client: PrismaClient | null = null
let connecting: Promise<PrismaClient> | null = null
let disconnecting: Promise<void> | null = null

async function verifyDatabase(prisma: PrismaClient): Promise<void> {
  const integrity = await prisma.$queryRawUnsafe<IntegrityResult[]>(
    'PRAGMA quick_check(1)'
  )

  if (
    integrity.length !== 1 ||
    integrity[0]?.quick_check !== 'ok'
  ) {
    throw new DatabaseStartupError('DATABASE_INTEGRITY_FAILED')
  }

  await prisma.$executeRawUnsafe('PRAGMA foreign_keys = ON')

  const foreignKeys = await prisma.$queryRawUnsafe<ForeignKeyResult[]>(
    'PRAGMA foreign_keys'
  )

  if (Number(foreignKeys[0]?.foreign_keys) !== 1) {
    throw new DatabaseStartupError('DATABASE_FOREIGN_KEYS_DISABLED')
  }

  const violations = await prisma.$queryRawUnsafe<
    Record<string, unknown>[]
  >('SELECT 1 AS violation FROM pragma_foreign_key_check LIMIT 1')

  if (violations.length > 0) {
    throw new DatabaseStartupError('DATABASE_INTEGRITY_FAILED')
  }

  const existingTables = await prisma.$queryRawUnsafe<
    Array<{ name: string }>
  >(
    "SELECT name FROM sqlite_master WHERE type = 'table'"
  )

  const tableNames = new Set(existingTables.map((table) => table.name))

  if (
    !tableNames.has('_prisma_migrations') ||
    REQUIRED_TABLES.some((table) => !tableNames.has(table))
  ) {
    throw new DatabaseStartupError('DATABASE_MIGRATION_REQUIRED')
  }

  const [migrationState] = await prisma.$queryRaw<MigrationState[]>`
    SELECT
      EXISTS(SELECT 1 FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL) AS failed,
      EXISTS(SELECT 1 FROM _prisma_migrations WHERE migration_name = ${INITIAL_MIGRATION}
        AND finished_at IS NOT NULL AND rolled_back_at IS NULL) AS initialApplied
  `

  if (!migrationState || Number(migrationState.failed) !== 0 || Number(migrationState.initialApplied) !== 1) {
    throw new DatabaseStartupError('DATABASE_MIGRATION_REQUIRED')
  }
}

async function initializeDatabase(): Promise<PrismaClient> {
  bootstrapDatabase()

  const databasePath = requireExistingDatabase()

  const adapter = new PrismaBetterSqlite3({
    url: `file:${databasePath.replace(/\\/g, '/')}`
  })

  const prisma = new PrismaClient({ adapter })

  try {
    await prisma.$connect()
    await verifyDatabase(prisma)
    await initializeStandardUnits(prisma)
    await initializeStandardCurrencies(prisma)
    await initializeInstallationState(prisma)

    client = prisma

    return prisma
  } catch (error: unknown) {
    await prisma.$disconnect().catch(() => undefined)
    throw error
  }
}

export async function connectDatabase(): Promise<PrismaClient> {
  if (resetPending) throw new Error('FACTORY_RESET_PENDING')
  if (disconnecting) {
    await disconnecting
  }
  if (resetPending) throw new Error('FACTORY_RESET_PENDING')

  if (client) {
    return client
  }

  if (!connecting) {
    const operation = initializeDatabase().finally(() => {
      if (connecting === operation) {
        connecting = null
      }
    })

    connecting = operation
  }

  return connecting
}

export function getPrismaClient(): PrismaClient {
  if (resetPending || !client) {
    throw new Error('DATABASE_NOT_CONNECTED')
  }

  return client
}

export async function disconnectDatabase(): Promise<void> {
  if (disconnecting) {
    return disconnecting
  }

  const operation = (async (): Promise<void> => {
    if (connecting) {
      await connecting.catch(() => undefined)
    }

    const current = client
    client = null

    if (current) {
      await current.$disconnect()
    }
  })()

  disconnecting = operation.finally(() => {
    disconnecting = null
  })

  return disconnecting
}
