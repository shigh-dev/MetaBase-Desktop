// src/main/modules/auth/auth.security.ts

import * as argon2 from 'argon2'
import type { Prisma } from '../../../../generated/prisma/client'
import {
  AUTH_LIMITS,
  isAuthPasswordInput,
  isNewAuthPassword
} from '../../../shared/contracts/auth'
import type { AuthErrorCode } from '../../../shared/contracts/auth'

export class AuthFault extends Error {
  constructor(public readonly code: AuthErrorCode) {
    super(code)
    this.name = 'AuthFault'
  }
}

interface RateBucket {
  startedAt: number
  attempts: number
}

const RATE_WINDOW_MS = 60_000
const MAX_SENDER_ATTEMPTS = 12
const MAX_IDENTITY_ATTEMPTS = 8
const MAX_GLOBAL_ATTEMPTS = 40
const MAX_BUCKETS = 256

const LOCK_DURATION_MS =
  AUTH_LIMITS.lockMinutes * 60_000

const rateBuckets = new Map<string, RateBucket>()
const accountLocks = new Map<string, Promise<void>>()

let dummyHashPromise: Promise<string> | null = null

function takeRateSlot(
  key: string,
  limit: number,
  now: number
): void {
  let bucket = rateBuckets.get(key)

  if (bucket && now - bucket.startedAt >= RATE_WINDOW_MS) {
    rateBuckets.delete(key)
    bucket = undefined
  }

  if (!bucket) {
    if (rateBuckets.size >= MAX_BUCKETS) {
      for (const [entryKey, entry] of rateBuckets) {
        if (now - entry.startedAt >= RATE_WINDOW_MS) {
          rateBuckets.delete(entryKey)
        }
      }
    }

    if (rateBuckets.size >= MAX_BUCKETS) {
      throw new AuthFault('RATE_LIMITED')
    }

    bucket = {
      startedAt: now,
      attempts: 0
    }

    rateBuckets.set(key, bucket)
  }

  if (bucket.attempts >= limit) {
    throw new AuthFault('RATE_LIMITED')
  }

  bucket.attempts += 1
}

export function enforceAuthRateLimit(
  senderId: number,
  username: string
): void {
  if (
    !Number.isSafeInteger(senderId) ||
    senderId <= 0 ||
    username.length === 0 ||
    username.length > AUTH_LIMITS.usernameMax
  ) {
    throw new AuthFault('ACCESS_DENIED')
  }

  const now = performance.now()

  takeRateSlot('global', MAX_GLOBAL_ATTEMPTS, now)
  takeRateSlot(`sender:${senderId}`, MAX_SENDER_ATTEMPTS, now)
  takeRateSlot(
    `identity:${username}`,
    MAX_IDENTITY_ATTEMPTS,
    now
  )
}

export async function withAccountLock<T>(
  username: string,
  action: () => Promise<T>
): Promise<T> {
  const key = username.toLowerCase()

  if (
    accountLocks.size >= MAX_BUCKETS &&
    !accountLocks.has(key)
  ) {
    throw new AuthFault('RATE_LIMITED')
  }

  const previous =
    accountLocks.get(key) ?? Promise.resolve()

  let release!: () => void

  const current = new Promise<void>((resolve) => {
    release = resolve
  })

  accountLocks.set(key, current)

  await previous

  try {
    return await action()
  } finally {
    release()

    if (accountLocks.get(key) === current) {
      accountLocks.delete(key)
    }
  }
}

async function getDummyPasswordHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = argon2.hash(
      'metabase-nonexistent-account-verification',
      {
        type: argon2.argon2id,
        memoryCost: 65_536,
        timeCost: 3,
        parallelism: 1,
        hashLength: 32
      }
    ).catch((error: unknown) => {
      dummyHashPromise = null
      throw error
    })
  }

  return dummyHashPromise
}

export async function verifyPassword(
  password: string,
  storedHash: string | null
): Promise<boolean> {
  if (!isAuthPasswordInput(password)) {
    return false
  }

  const hash = storedHash ?? await getDummyPasswordHash()

  if (
    !hash.startsWith('$argon2id$') ||
    hash.length > 1024
  ) {
    if (storedHash !== null) {
      await argon2.verify(
        await getDummyPasswordHash(),
        password
      )
    }

    return false
  }

  try {
    const valid = await argon2.verify(hash, password)

    return storedHash !== null && valid
  } catch {
    throw new AuthFault('UNAVAILABLE')
  }
}

export function isCredentialLocked(
  userLockedUntil: Date | null,
  credentialLockedUntil: Date | null,
  now = new Date()
): boolean {
  return (
    (
      userLockedUntil !== null &&
      userLockedUntil > now
    ) ||
    (
      credentialLockedUntil !== null &&
      credentialLockedUntil > now
    )
  )
}

export async function recordFailedPassword(
  tx: Prisma.TransactionClient,
  userId: string
): Promise<void> {
  const now = new Date()

  const user = await tx.user.update({
    where: { id: userId },
    data: {
      failedLoginCount: { increment: 1 }
    },
    select: {
      failedLoginCount: true
    }
  })

  const credential = await tx.userCredential.update({
    where: { userId },
    data: {
      failedAttemptCount: { increment: 1 },
      lastFailedAt: now
    },
    select: {
      failedAttemptCount: true
    }
  })

  if (
    user.failedLoginCount >= AUTH_LIMITS.maxFailedAttempts ||
    credential.failedAttemptCount >=
      AUTH_LIMITS.maxFailedAttempts
  ) {
    const lockedUntil = new Date(
      now.getTime() + LOCK_DURATION_MS
    )

    await tx.user.update({
      where: { id: userId },
      data: { lockedUntil }
    })

    await tx.userCredential.update({
      where: { userId },
      data: { lockedUntil }
    })
  }
}

export async function resetFailedPassword(
  tx: Prisma.TransactionClient,
  userId: string
): Promise<void> {
  await tx.user.update({
    where: { id: userId },
    data: {
      failedLoginCount: 0,
      lockedUntil: null
    }
  })

  await tx.userCredential.update({
    where: { userId },
    data: {
      failedAttemptCount: 0,
      lockedUntil: null,
      lastVerifiedAt: new Date()
    }
  })
}

export function validateNewPassword(
  password: string,
  _username: string
): void {
  if (!isNewAuthPassword(password)) {
    throw new AuthFault('INVALID_CREDENTIALS')
  }
}
export async function hashNewPassword(
  password: string,
  username: string
): Promise<string> {
  validateNewPassword(password, username)

  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 65_536,
    timeCost: 3,
    parallelism: 1,
    hashLength: 32
  })
}