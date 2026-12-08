// src/main/database/paths.ts

import { app } from 'electron'
import { lstatSync, mkdirSync, realpathSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'

export type DatabaseFileStatus = 'MISSING' | 'EMPTY' | 'PRESENT'

export type DatabasePathErrorCode =
  | 'DATABASE_NOT_FOUND'
  | 'DATABASE_INVALID_FILE'
  | 'DATABASE_UNSAFE_DIRECTORY'

export class DatabasePathError extends Error {
  constructor(
    public readonly code: DatabasePathErrorCode
  ) {
    super(code)
    this.name = 'DatabasePathError'
  }
}

function isFileNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ENOENT'
  )
}

export function getDatabasePath(): string {
  if (!app.isReady()) {
    throw new Error('ELECTRON_NOT_READY')
  }

  if (!app.isPackaged) {
    return join(app.getAppPath(), 'dev.db')
  }

  return join(
    app.getPath('userData'),
    'data',
    'metabase.db'
  )
}

export function ensureDatabaseDirectory(): string {
  const directory = dirname(getDatabasePath())

  mkdirSync(directory, {
    recursive: true,
    mode: 0o700
  })

  const entry = lstatSync(directory)

  if (!entry.isDirectory() || entry.isSymbolicLink()) {
    throw new DatabasePathError(
      'DATABASE_UNSAFE_DIRECTORY'
    )
  }

  return directory
}

export function getDatabaseFileStatus(): DatabaseFileStatus {
  const path = getDatabasePath()

  try {
    const entry = lstatSync(path)

    if (
      !entry.isFile() ||
      entry.isSymbolicLink()
    ) {
      throw new DatabasePathError(
        'DATABASE_INVALID_FILE'
      )
    }

    return entry.size === 0 ? 'EMPTY' : 'PRESENT'
  } catch (error: unknown) {
    if (isFileNotFound(error)) {
      return 'MISSING'
    }

    throw error
  }
}

export function requireExistingDatabase(): string {
  if (getDatabaseFileStatus() !== 'PRESENT') {
    throw new DatabasePathError(
      'DATABASE_NOT_FOUND'
    )
  }

  return getDatabasePath()
}

export function getLegacySecurityDirectory(): string {
  return join(app.getPath('userData'), 'security')
}

export function getDevelopmentSecurityRoot(): string {
  if (app.isPackaged) throw new Error('DEVELOPMENT_SCOPE_REQUIRED')
  const project = realpathSync(app.getAppPath())
  const key = createHash('sha256').update(
    process.platform === 'win32' ? project.toLowerCase() : project
  ).digest('hex')
  return join(app.getPath('userData'), 'development-security', key)
}

export function getSecurityDirectory(): string {
  return app.isPackaged
    ? getLegacySecurityDirectory()
    : join(getDevelopmentSecurityRoot(), 'active')
}

export function assertSafeDirectory(path: string): void {
  const entry = lstatSync(path)
  if (!entry.isDirectory() || entry.isSymbolicLink()) {
    throw new DatabasePathError('DATABASE_UNSAFE_DIRECTORY')
  }
}


export function assertNoOrphanedDatabaseSidecars(): void {
  const path = getDatabasePath()
  for (const suffix of ['-wal', '-shm', '-journal']) {
    try {
      lstatSync(path + suffix)
    } catch (error) {
      if (isFileNotFound(error)) continue
      throw error
    }
    throw new DatabasePathError('DATABASE_INVALID_FILE')
  }
}
