// src/main/modules/password-recovery/password-recovery.store.ts

import { safeStorage } from 'electron'
import { randomUUID } from 'node:crypto'
import { lstat, mkdir, open, readFile, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { assertSafeDirectory, getSecurityDirectory } from '../../database/paths'
import { RECOVERY_LIMITS } from '../../../shared/contracts/password-recovery'

export const RECOVERY_STORAGE_REF = 'password-recovery/v1'
const identifier = z.string().min(1).max(128)
const timestamp = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const recordSchema = z.object({
  format: z.literal(1),
  userId: identifier,
  tenantId: identifier,
  deviceId: identifier,
  factorId: identifier,
  secret: z.string().regex(/^[A-Z2-7]{32}$/),
  lastStep: timestamp,
  attempts: z.number().int().min(0).max(RECOVERY_LIMITS.maxAttempts),
  windowStartedAt: timestamp,
  blockedUntil: timestamp
}).strict()

export type RecoveryRecord = z.infer<typeof recordSchema>
export type RecoveryBinding = Pick<RecoveryRecord, 'userId' | 'tenantId' | 'deviceId' | 'factorId'>

export function matchesRecoveryBinding(record: RecoveryRecord, binding: RecoveryBinding): boolean {
  return record.userId === binding.userId && record.tenantId === binding.tenantId &&
    record.deviceId === binding.deviceId && record.factorId === binding.factorId
}

function missing(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'
}

// Keep the secret outside the database and bound to the existing installation vault.
// No plaintext fallback. Do not touch registration or license files.
async function directory(create: boolean, root = getSecurityDirectory()): Promise<string | null> {
  assertSafeDirectory(root)
  const path = join(root, 'password-recovery')
  if (create) await mkdir(path, { mode: 0o700, recursive: true })
  try {
    const info = await lstat(path)
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('RECOVERY_STORAGE_UNSAFE')
    return path
  } catch (error) {
    if (!create && missing(error)) return null
    throw error
  }
}

const FILE = 'active.dat'
const MAX_BYTES = 16384

async function checkFile(path: string): Promise<boolean> {
  try {
    const info = await lstat(path)
    if (!info.isFile() || info.isSymbolicLink() || info.size < 1 || info.size > MAX_BYTES)
      throw new Error('RECOVERY_STORAGE_UNSAFE')
    return true
  } catch (error) {
    if (missing(error)) return false
    throw error
  }
}

export async function readRecoveryRecord(root?:string): Promise<RecoveryRecord | null> {
  const dir = await directory(false,root)
  if (!dir) return null
  const path = join(dir, FILE)
  if (!await checkFile(path)) return null
  if (!await safeStorage.isAsyncEncryptionAvailable()) throw new Error('RECOVERY_ENCRYPTION_UNAVAILABLE')
  const bytes = await readFile(path)
  if (bytes.length > MAX_BYTES) throw new Error('RECOVERY_STORAGE_UNSAFE')
  const { result } = await safeStorage.decryptStringAsync(bytes)
  const parsed = recordSchema.safeParse(JSON.parse(result))
  if (!parsed.success) throw new Error('RECOVERY_STORAGE_INVALID')
  return parsed.data
}

export async function writeRecoveryRecord(record: RecoveryRecord, root?:string): Promise<void> {
  const checked = recordSchema.parse(record)
  if (!await safeStorage.isAsyncEncryptionAvailable()) throw new Error('RECOVERY_ENCRYPTION_UNAVAILABLE')
  const encrypted = await safeStorage.encryptStringAsync(JSON.stringify(checked))
  if (!encrypted.length || encrypted.length > MAX_BYTES) throw new Error('RECOVERY_STORAGE_INVALID')
  const dir = await directory(true,root)
  if (!dir) throw new Error('RECOVERY_STORAGE_UNAVAILABLE')
  const target = join(dir, FILE)
  const temporary = join(dir, randomUUID() + '.tmp')
  try {
    await checkFile(target)
    const handle = await open(temporary, 'wx', 0o600)
    try {
      await handle.writeFile(encrypted)
      await handle.sync()
    } finally {
      await handle.close()
    }
    assertSafeDirectory(dir)
    await rename(temporary, target)
  } finally {
    await rm(temporary, { force: true }).catch(() => undefined)
  }
}

export async function removeRecoveryRecord(): Promise<void> {
  const dir = await directory(false)
  if (!dir) return
  const file = join(dir, FILE)
  // The directory is trusted; unlink a malformed regular file without decrypting it.
  try {
    const info = await lstat(file)
    if (!info.isFile() || info.isSymbolicLink()) throw new Error('RECOVERY_STORAGE_UNSAFE')
    await rm(file)
  } catch (error) {
    if (!missing(error)) throw error
  }
}

/** Reserve a guess before verification so cancelling/restarting cannot restore the budget. */
export function reserveRecoveryAttempt(record: RecoveryRecord, now: number): RecoveryRecord | null {
  if (now < record.windowStartedAt || now < record.blockedUntil) return null
  const reset = now - record.windowStartedAt >= RECOVERY_LIMITS.attemptWindowMs ||
    (record.blockedUntil !== 0 && now >= record.blockedUntil)
  const count = (reset ? 0 : record.attempts) + 1
  if (count > RECOVERY_LIMITS.maxAttempts) return null
  return {
    ...record,
    attempts: count,
    windowStartedAt: reset ? now : record.windowStartedAt,
    blockedUntil: count === RECOVERY_LIMITS.maxAttempts ? now + RECOVERY_LIMITS.attemptWindowMs : 0
  }
}

export function acceptRecoveryStep(record: RecoveryRecord, step: number, now: number): RecoveryRecord {
  if (step <= record.lastStep) throw new Error('RECOVERY_REPLAY')
  return { ...record, lastStep: step, attempts: 0, windowStartedAt: now, blockedUntil: 0 }
}
