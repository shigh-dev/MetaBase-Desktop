// src/main/database/bootstrap.ts
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, linkSync, unlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import Database from 'better-sqlite3'
import { discoverBackupSchema, databaseSchemaHash } from '../modules/backup/backup.schema'
import {
  assertNoOrphanedDatabaseSidecars,
  ensureDatabaseDirectory,
  getDatabaseFileStatus,
  getDatabasePath
} from './paths'

interface Migration {
  name: string
  sql: string
  checksum: string
}

interface MigrationRecord {
  migration_name: string
  checksum: string
  finished_at: string | null
  rolled_back_at: string | null
}

const INITIAL_MIGRATION = '20261114071448_initial_schema'

const migrationFiles = import.meta.glob<string>('../../../prisma/migrations/*/migration.sql', {
  query: '?raw',
  import: 'default',
  eager: true
})

function loadMigrations(): Migration[] {
  const migrations = Object.entries(migrationFiles).map(([path, sql]): Migration => {
    const match = path.replace(/\\/g, '/').match(/\/([^/]+)\/migration\.sql$/)

    if (!match || !sql.trim()) {
      throw new Error('DATABASE_MIGRATION_BUNDLE_INVALID')
    }

    if (/(?:^|[;\r\n])\s*(?:BEGIN|COMMIT|ROLLBACK|END|SAVEPOINT|RELEASE)\b/i.test(sql)) {
      throw new Error('DATABASE_MIGRATION_TRANSACTION_UNSUPPORTED')
    }

    return {
      name: match[1],
      sql,
      checksum: createHash('sha256').update(sql, 'utf8').digest('hex')
    }
  })

  migrations.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))

  if (
    !migrations.some((migration) => migration.name === INITIAL_MIGRATION) ||
    new Set(migrations.map((migration) => migration.name)).size !== migrations.length
  ) {
    throw new Error('DATABASE_MIGRATION_BUNDLE_INVALID')
  }

  return migrations
}

function verifyIntegrity(db: Database.Database): void {
  const integrity = db.pragma('quick_check(1)', { simple: true })

  if (integrity !== 'ok') {
    throw new Error('DATABASE_INTEGRITY_FAILED')
  }

  const violations = db.pragma('foreign_key_check')

  if (!Array.isArray(violations) || violations.length > 0) {
    throw new Error('DATABASE_INTEGRITY_FAILED')
  }
}

function applyMigrations(db: Database.Database, migrations: Migration[]): boolean {
  const existingTables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all() as Array<{ name: string }>

  const hasHistory = existingTables.some((table) => table.name === '_prisma_migrations')

  if (!hasHistory && existingTables.some((table) => !table.name.startsWith('sqlite_'))) {
    throw new Error('DATABASE_MIGRATION_HISTORY_MISSING')
  }

  db.exec(`
     CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
       "id" VARCHAR(36) PRIMARY KEY NOT NULL,
       "checksum" VARCHAR(64) NOT NULL,
       "finished_at" DATETIME,
       "migration_name" VARCHAR(255) NOT NULL,
       "logs" TEXT,
       "rolled_back_at" DATETIME,
       "started_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
       "applied_steps_count" INTEGER NOT NULL DEFAULT 0
     )
   `)

  const history = db
    .prepare(
      `
     SELECT migration_name, checksum, finished_at, rolled_back_at
     FROM "_prisma_migrations"
   `
    )
    .all() as MigrationRecord[]

  const available = new Map(migrations.map((migration) => [migration.name, migration]))

  const applied = new Set<string>()

  for (const record of history) {
    if (record.rolled_back_at !== null) {
      continue
    }

    const migration = available.get(record.migration_name)

    if (
      !migration ||
      record.finished_at === null ||
      record.checksum !== migration.checksum ||
      applied.has(record.migration_name)
    ) {
      throw new Error('DATABASE_MIGRATION_HISTORY_INVALID')
    }

    applied.add(record.migration_name)
  }

  let pendingFound = false

  for (const migration of migrations) {
    if (!applied.has(migration.name)) {
      pendingFound = true
    } else if (pendingFound) {
      throw new Error('DATABASE_MIGRATION_ORDER_INVALID')
    }
  }

  const recordMigration = db.prepare(`
     INSERT INTO "_prisma_migrations" (
       id,
       checksum,
       finished_at,
       migration_name,
       started_at,
       applied_steps_count
     )
     VALUES (?, ?, ?, ?, ?, 1)
   `)

  let changed = false
  for (const migration of migrations) {
    if (applied.has(migration.name)) {
      continue
    }

    db.exec(migration.sql)

    if (!db.inTransaction) {
      throw new Error('DATABASE_MIGRATION_TRANSACTION_LOST')
    }

    const timestamp = new Date().toISOString()

    recordMigration.run(randomUUID(), migration.checksum, timestamp, migration.name, timestamp)
    changed = true
  }
  return changed || !hasHistory
}

function initializeDatabaseFile(
  databasePath: string,
  fileMustExist: boolean,
  migrations: Migration[],
  inspect?: (db: Database.Database) => void
): void {
  const db = new Database(databasePath, {
    fileMustExist,
    timeout: 10000
  })

  try {
    db.pragma('foreign_keys = OFF')
    db.exec('BEGIN IMMEDIATE')

    let changed = false
    try {
      // Inspect the locked database before changing its schema.
      verifyIntegrity(db)
      changed = applyMigrations(db, migrations)
      if (changed) verifyIntegrity(db)
      db.exec('COMMIT')
    } catch (error: unknown) {
      if (db.inTransaction) {
        db.exec('ROLLBACK')
      }

      throw error
    }

    db.pragma('foreign_keys = ON')

    if (db.pragma('foreign_keys', { simple: true }) !== 1) {
      throw new Error('DATABASE_FOREIGN_KEYS_DISABLED')
    }

    // Prisma independently verifies the reopened connection. Retain the post-commit
    // check here whenever schema or history changed.
    if (changed) verifyIntegrity(db)
    inspect?.(db)
  } finally {
    db.close()
  }
}

export function bootstrapDatabase(): void {
  const migrations = loadMigrations()
  const status = getDatabaseFileStatus()

  ensureDatabaseDirectory()

  const databasePath = getDatabasePath()

  if (status !== 'PRESENT') assertNoOrphanedDatabaseSidecars()

  if (status === 'PRESENT' || status === 'EMPTY') {
    initializeDatabaseFile(databasePath, true, migrations)
    return
  }

  const temporaryPath = join(dirname(databasePath), `.metabase-bootstrap-${randomUUID()}.db`)

  try {
    initializeDatabaseFile(temporaryPath, false, migrations)

    linkSync(temporaryPath, databasePath)
  } finally {
    if (existsSync(temporaryPath)) {
      unlinkSync(temporaryPath)
    }
  }
}

/** Rehearse the bundled schema without writing any live data. */
export function assertFreshResetSchema(): void {
  const schema = (db: Database.Database) => databaseSchemaHash(discoverBackupSchema({
    all: sql => db.prepare(sql).all() as Record<string, unknown>[]
  }).filter(table => table.name !== '_prisma_migrations'))
  const current = new Database(getDatabasePath(), { readonly: true, fileMustExist: true, timeout: 10000 })
  try {
    const expected = schema(current)
    initializeDatabaseFile(':memory:', false, loadMigrations(), blank => {
      if (schema(blank) !== expected) throw new Error('FACTORY_RESET_SCHEMA_MISMATCH')
    })
  } finally { current.close() }
}
