// src/main/modules/password-recovery/password-recovery.service.ts

import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { safeStorage } from 'electron'
import type { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { requireActiveLicenseWithDevice } from '../license/license.service'
import { authSessionService } from '../auth/auth.session'
import type { AuthenticatedContext } from '../auth/auth.session'
import {
  enforceAuthRateLimit, hashNewPassword, recordFailedPassword,
  resetFailedPassword, verifyPassword, withAccountLock
} from '../auth/auth.security'
import { normalizeAuthUsername } from '../../../shared/contracts/auth'
import { RECOVERY_LIMITS } from '../../../shared/contracts/password-recovery'
import type {
  EnrollmentResult, RecoveryConfirmRequest, RecoveryError, RecoveryGrant,
  RecoveryResetRequest, RecoveryResetResult, RecoveryStatus
} from '../../../shared/contracts/password-recovery'
import { assertResetCooldown, type ResetBinding } from '../factory-reset/factory-reset.security'
import { createRecoveryEnrollment, verifyRecoveryCode } from './password-recovery.totp'
import {
  acceptRecoveryStep, matchesRecoveryBinding, readRecoveryRecord, RECOVERY_STORAGE_REF,
  removeRecoveryRecord, reserveRecoveryAttempt, writeRecoveryRecord
} from './password-recovery.store'
import type { RecoveryRecord } from './password-recovery.store'

export class RecoveryFault extends Error {
  constructor(readonly code: RecoveryError) {
    super(code)
    this.name = 'RecoveryFault'
  }
}

const PURPOSE = 'password-recovery'
const FACTOR_NAME = 'MetaBase Password Recovery'
const FACTOR_FILTER = {
  authenticatorType: 'TOTP',
  secretStorageRef: RECOVERY_STORAGE_REF,
  name: FACTOR_NAME,
  status: 'ACTIVE',
  revokedAt: null
} as const

function fail(code: RecoveryError): never { throw new RecoveryFault(code) }

function digest(token: string): string {
  return createHash('sha256').update('metabase-password-recovery-v1\0').update(token).digest('hex')
}
function newToken(): string { return randomBytes(32).toString('hex') }
function matchesToken(token: string, hash: string): boolean {
  return timingSafeEqual(Buffer.from(digest(token), 'hex'), Buffer.from(hash, 'hex'))
}

function ownerWhere(tenantId: string, now: Date): Prisma.UserWhereInput {
  return {
    status: 'ACTIVE',
    credential: { is: { status: 'ACTIVE', revokedAt: null, hashAlgorithm: 'ARGON2ID' } },
    memberships: { some: {
      tenantId, status: 'ACTIVE', archivedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      tenant: { is: { status: 'ACTIVE', archivedAt: null } },
      roleAssignments: { some: {
        tenantId, status: 'ACTIVE', scope: 'TENANT', targetKey: `TENANT:${tenantId}`,
        legalEntityId: null, branchId: null, revokedAt: null, validFrom: { lte: now },
        OR: [{ validUntil: null }, { validUntil: { gt: now } }],
        role: { is: {
          tenantId, ownerKey: tenantId, code: 'OWNER', kind: 'TENANT',
          isSystemProtected: true, status: 'ACTIVE', archivedAt: null
        } }
      } }
    } }
  }
}

// Derive the only eligible owner from verified local license + protected role.
// Do not accept userId, tenantId, deviceId or a username from a recovery request.
async function resolveOwner() {
  const { claims, deviceId } = await requireActiveLicenseWithDevice()
  const db = await connectDatabase()
  const users = await db.user.findMany({
    where: ownerWhere(claims.tenantId, new Date()),
    select: {
      id: true, username: true, usernameNormalized: true,
      credential: { select: { passwordHash: true, credentialVersion: true, passwordSetAt: true, passwordChangedAt: true } }
    },
    take: 2
  })
  const user = users[0]
  if (users.length !== 1 || !user || !user.username || !user.usernameNormalized || !user.credential)
    fail('ACCESS_DENIED')
  return {
    db, userId: user.id, tenantId: claims.tenantId, deviceId,
    username: user.username, key: normalizeAuthUsername(user.usernameNormalized),
    passwordHash: user.credential.passwordHash, credentialVersion: user.credential.credentialVersion,
    passwordAt: new Date(Math.max(user.credential.passwordSetAt.getTime(), user.credential.passwordChangedAt?.getTime() ?? 0))
  }
}
type Owner = Awaited<ReturnType<typeof resolveOwner>>

type Binding = Pick<Owner, 'userId' | 'tenantId' | 'deviceId' | 'credentialVersion'>
function sameOwner(a: Binding, b: Binding): boolean {
  return a.userId === b.userId && a.tenantId === b.tenantId && a.deviceId === b.deviceId &&
    a.credentialVersion === b.credentialVersion
}
function binding(owner: Owner): Binding {
  return {
    userId: owner.userId, tenantId: owner.tenantId, deviceId: owner.deviceId,
    credentialVersion: owner.credentialVersion
  }
}
function sameSession(context: AuthenticatedContext, owner: Owner): boolean {
  return context.userId === owner.userId && context.tenantId === owner.tenantId &&
    context.deviceId === owner.deviceId && context.credentialVersion === owner.credentialVersion
}

interface PendingEnrollment {
  owner: Binding
  senderId: number
  sessionId: string
  tokenHash: string
  secret: string
  deadline: number
  attempts: number
}
interface PendingGrant {
  owner: Binding
  senderId: number
  tokenHash: string
  factorId: string
  challengeId: string
  deadline: number
}

class PasswordRecoveryService {
  private enrollment: PendingEnrollment | null = null
  private grant: PendingGrant | null = null
  private enrollmentTimer: ReturnType<typeof setTimeout> | undefined
  private grantTimer: ReturnType<typeof setTimeout> | undefined

  private clearEnrollment(): void {
    clearTimeout(this.enrollmentTimer)
    this.enrollmentTimer = undefined
    this.enrollment = null
  }
  private clearGrant(): void {
    clearTimeout(this.grantTimer)
    this.grantTimer = undefined
    this.grant = null
  }

  private async assertSession(senderId: number, owner: Owner): Promise<AuthenticatedContext> {
    const context = await authSessionService.requireAuthenticated(senderId)
    if (!sameSession(context, owner)) fail('ACCESS_DENIED')
    return context
  }
  private async assertAnonymous(senderId: number): Promise<void> {
    if ((await authSessionService.inspect(senderId)).state !== 'ANONYMOUS') fail('ACCESS_DENIED')
  }

  private async withOwner<T>(
    senderId: number, authenticated: boolean,
    work: (owner: Owner, context: AuthenticatedContext | null) => Promise<T>
  ): Promise<T> {
    if (!Number.isSafeInteger(senderId) || senderId <= 0) fail('ACCESS_DENIED')
    const initial = await resolveOwner()
    return withAccountLock(initial.key, async () => {
      const owner = await resolveOwner()
      if (!sameOwner(initial, owner) || initial.key !== owner.key) fail('ACCESS_DENIED')
      if (authenticated) return work(owner, await this.assertSession(senderId, owner))
      await this.assertAnonymous(senderId)
      return work(owner, null)
    })
  }

  private async activeFactor(owner: Owner) {
    const rows = await owner.db.userAuthenticator.findMany({
      where: { userId: owner.userId, ...FACTOR_FILTER },
      select: { id: true, lastUsedAt: true, version: true, activatedAt: true },
      take: 2
    })
    if (rows.length > 1) fail('UNAVAILABLE')
    return rows[0] ?? null
  }

  private async activeRecord(owner: Owner) {
    const factor = await this.activeFactor(owner)
    if (!factor) fail('NOT_ENABLED')
    const record = await readRecoveryRecord()
    if (!record || !matchesRecoveryBinding(record, { ...binding(owner), factorId: factor.id }))
      fail('UNAVAILABLE')
    return { factor, record }
  }

  private async statusFor(owner: Owner): Promise<RecoveryStatus> {
    try {
      await this.activeRecord(owner)
      return { state: 'ACTIVE' }
    } catch (error) {
      return { state: error instanceof RecoveryFault && error.code === 'NOT_ENABLED' ? 'DISABLED' : 'UNAVAILABLE' }
    }
  }

  // Internal-only snapshot for authenticated/automatic backup. Never an RPC.
  async readForPortableBackup(expected: { tenantId:string; deviceId:string; userId:string }): Promise<RecoveryRecord | null> {
    const initial = await resolveOwner()
    return withAccountLock(initial.key, async () => {
      const owner = await resolveOwner()
      if (!sameOwner(initial,owner) || owner.tenantId !== expected.tenantId ||
          owner.deviceId !== expected.deviceId || owner.userId !== expected.userId) fail('ACCESS_DENIED')
      const factor = await this.activeFactor(owner)
      if (!factor) return null
      const record = await readRecoveryRecord()
      if (!record || !matchesRecoveryBinding(record, { ...binding(owner), factorId:factor.id })) fail('UNAVAILABLE')
      const dbStep = factor.lastUsedAt ? Math.floor(factor.lastUsedAt.getTime() / (RECOVERY_LIMITS.periodSeconds * 1000)) : 0
      return { ...record, lastStep:Math.max(record.lastStep,dbStep) }
    })
  }

  async status(senderId: number, authenticated: boolean): Promise<RecoveryStatus> {
    return this.withOwner(senderId, authenticated, owner => this.statusFor(owner))
  }

  private async confirmPassword(senderId: number, owner: Owner, password: string): Promise<void> {
    enforceAuthRateLimit(senderId, owner.key)
    if (!await verifyPassword(password, owner.passwordHash)) {
      await owner.db.$transaction(tx => recordFailedPassword(tx, owner.userId))
      fail('INVALID_PASSWORD')
    }
    await this.assertSession(senderId, owner)
    await owner.db.$transaction(tx => resetFailedPassword(tx, owner.userId))
  }

  async beginEnrollment(senderId: number, password: string): Promise<EnrollmentResult> {
    return this.withOwner(senderId, true, async (owner, context) => {
      if (!context) fail('ACCESS_DENIED')
      await this.confirmPassword(senderId, owner, password)
      if (await this.activeFactor(owner)) fail('ALREADY_ENABLED')
      if (!await safeStorage.isAsyncEncryptionAvailable()) fail('UNAVAILABLE')
      const { secret, qr } = createRecoveryEnrollment()
      const token = newToken()
      this.clearEnrollment()
      this.enrollment = {
        owner: binding(owner), senderId, sessionId: context.sessionId, tokenHash: digest(token),
        secret, deadline: performance.now() + RECOVERY_LIMITS.enrollmentMs, attempts: 0
      }
      this.enrollmentTimer = setTimeout(() => this.clearEnrollment(), RECOVERY_LIMITS.enrollmentMs)
      this.enrollmentTimer.unref()
      return { token, qr, expiresInMs: RECOVERY_LIMITS.enrollmentMs }
    })
  }

  async confirmEnrollment(senderId: number, request: RecoveryConfirmRequest): Promise<RecoveryStatus> {
    return this.withOwner(senderId, true, async (owner, context) => {
      const pending = this.enrollment
      if (!pending || !context || pending.senderId !== senderId ||
          pending.sessionId !== context.sessionId || !sameOwner(pending.owner, owner) ||
          !matchesToken(request.token, pending.tokenHash) || performance.now() >= pending.deadline)
        fail('EXPIRED')
      if (pending.attempts >= RECOVERY_LIMITS.maxAttempts) fail('RATE_LIMITED')
      pending.attempts += 1
      const now = Date.now()
      const step = await verifyRecoveryCode(pending.secret, request.code, now, null)
      if (step === null) {
        if (pending.attempts >= RECOVERY_LIMITS.maxAttempts) {
          this.clearEnrollment()
          fail('RATE_LIMITED')
        }
        fail('INVALID_CODE')
      }
      const freshContext = await this.assertSession(senderId, owner)
      if (freshContext.sessionId !== pending.sessionId || this.enrollment !== pending ||
          performance.now() >= pending.deadline) fail('EXPIRED')
      if (await this.activeFactor(owner)) fail('ALREADY_ENABLED')
      const factorId = randomUUID()
      const record: RecoveryRecord = {
        format: 1, userId: owner.userId, tenantId: owner.tenantId, deviceId: owner.deviceId,
        factorId, secret: pending.secret, lastStep: step, attempts: 0, windowStartedAt: now, blockedUntil: 0
      }
      this.clearEnrollment()
      this.clearGrant()

      // Write the installation-bound secret first. A crash or failed DB commit can
      // leave recovery unavailable, never create a usable unregistered factor.
      await writeRecoveryRecord(record)
      try {
        await owner.db.$transaction(async tx => {
          const existing = await tx.user.findFirst({
            where: { id: owner.userId, ...ownerWhere(owner.tenantId, new Date()) },
            select: { credential: { select: { credentialVersion: true } } }
          })
          if (existing?.credential?.credentialVersion !== owner.credentialVersion) fail('ACCESS_DENIED')
          await tx.userAuthenticator.updateMany({
            where: { userId: owner.userId, ...FACTOR_FILTER },
            data: { status: 'REVOKED', revokedAt: new Date(now), revocationReasonCode: 'RECOVERY_REPLACED',
              version: { increment: 1 } }
          })
          await tx.userAuthenticator.create({
            data: {
              id: factorId, userId: owner.userId, authenticatorType: 'TOTP', status: 'ACTIVE',
              name: FACTOR_NAME, secretStorageRef: RECOVERY_STORAGE_REF, secretKeyVersion: 1,
              issuer: 'MetaBase', accountLabel: 'Owner', algorithm: 'SHA1',
              digits: RECOVERY_LIMITS.digits, periodSeconds: RECOVERY_LIMITS.periodSeconds,
              isPrimary: false, activatedAt: new Date(now), lastVerifiedAt: new Date(now),
              lastUsedAt: new Date(step * RECOVERY_LIMITS.periodSeconds * 1000)
            }
          })
          await tx.authChallenge.updateMany({
            where: { userId: owner.userId, purposeKey: PURPOSE, status: 'VERIFIED' },
            data: { status: 'CANCELLED', cancelledAt: new Date(now), challengeTokenHash: null,
              cancellationReasonCode: 'RECOVERY_REPLACED' }
          })
          await tx.credentialEvent.create({
            data: { userId: owner.userId, deviceId: owner.deviceId, sessionId: freshContext.sessionId,
              authenticatorId: factorId, eventType: 'AUTHENTICATOR_REGISTERED', outcome: 'SUCCESS',
              eventCode: PURPOSE }
          })
        })
      } catch (error) {
        await removeRecoveryRecord().catch(() => undefined)
        throw error
      }
      return { state: 'ACTIVE' }
    })
  }

  async cancelEnrollment(senderId: number, token: string): Promise<null> {
    return this.withOwner(senderId, true, async (owner, context) => {
      const pending = this.enrollment
      if (pending && context && pending.senderId === senderId && pending.sessionId === context.sessionId &&
          sameOwner(pending.owner, owner) && matchesToken(token, pending.tokenHash)) this.clearEnrollment()
      return null
    })
  }

  private async consumeOwnerCode(owner: Owner, code: string): Promise<void> {
    const { factor, record } = await this.activeRecord(owner)
    const now = Date.now()
    const reserved = reserveRecoveryAttempt(record, now)
    if (!reserved) fail('RATE_LIMITED')
    await writeRecoveryRecord(reserved)
    const previous = factor.lastUsedAt ? Math.floor(factor.lastUsedAt.getTime() / (RECOVERY_LIMITS.periodSeconds * 1000)) : -1
    const step = await verifyRecoveryCode(record.secret, code, now, Math.max(record.lastStep, previous))
    if (step === null) fail('INVALID_CODE')
    await writeRecoveryRecord(acceptRecoveryStep(reserved, step, now))
    const used = new Date(step * RECOVERY_LIMITS.periodSeconds * 1000)
    const changed = await owner.db.userAuthenticator.updateMany({
      where: { id: factor.id, userId: owner.userId, ...FACTOR_FILTER, version: factor.version,
        OR: [{ lastUsedAt: null }, { lastUsedAt: { lt: used } }] },
      data: { lastUsedAt: used, lastVerifiedAt: new Date(now), version: { increment: 1 } }
    })
    if (changed.count !== 1) fail('EXPIRED')
  }

  private async resetBinding(senderId: number, owner: Owner, context: AuthenticatedContext): Promise<ResetBinding> {
    const { factor } = await this.activeRecord(owner)
    assertResetCooldown(owner.passwordAt, factor.activatedAt)
    return { ...binding(owner), senderId, sessionId: context.sessionId, factorId: factor.id, factorVersion: factor.version }
  }

  async beginFactoryReset(senderId: number, password: string): Promise<ResetBinding> {
    return this.withOwner(senderId, true, async (owner, context) => {
      if (!context) fail('ACCESS_DENIED')
      await this.confirmPassword(senderId, owner, password)
      const current = await this.assertSession(senderId, owner)
      if (current.sessionId !== context.sessionId) fail('ACCESS_DENIED')
      return this.resetBinding(senderId, owner, current)
    })
  }

  async authorizeFactoryReset<T>(senderId: number, code: string, claim: (binding: ResetBinding) => void,
      work: (binding: ResetBinding, reauthorize: () => Promise<void>) => Promise<T>): Promise<T> {
    return this.withOwner(senderId, true, async (owner, context) => {
      if (!context) fail('ACCESS_DENIED')
      const proof = await this.resetBinding(senderId, owner, context)
      claim(proof)
      await this.consumeOwnerCode(owner, code)
      const current = await this.assertSession(senderId, owner)
      if (current.sessionId !== context.sessionId) fail('ACCESS_DENIED')
      this.clearEnrollment()
      this.clearGrant()
      return work(proof, async () => {
        const latest = await resolveOwner()
        if (!sameOwner(owner, latest)) fail('ACCESS_DENIED')
        const verified = await this.assertSession(senderId, latest)
        if (verified.sessionId !== context.sessionId) fail('ACCESS_DENIED')
        const { factor } = await this.activeRecord(latest)
        if (factor.id !== proof.factorId || factor.version !== proof.factorVersion + 1) fail('EXPIRED')
        assertResetCooldown(latest.passwordAt, factor.activatedAt)
      })
    })
  }

  async disable(senderId: number, password: string, code: string): Promise<RecoveryStatus> {
    return this.withOwner(senderId, true, async (owner, context) => {
      if (!context) fail('ACCESS_DENIED')
      await this.confirmPassword(senderId, owner, password)
      await this.consumeOwnerCode(owner, code)
      const current = await this.assertSession(senderId, owner)
      if (current.sessionId !== context.sessionId) fail('ACCESS_DENIED')
      this.clearEnrollment()
      this.clearGrant()
      // Unlink first: restoring an old database cannot make the deleted key usable.
      await removeRecoveryRecord()
      const now = new Date()
      await owner.db.$transaction(async tx => {
        const existing = await tx.user.findFirst({
          where: { id: owner.userId, ...ownerWhere(owner.tenantId, now) },
          select: { credential: { select: { credentialVersion: true } } }
        })
        if (existing?.credential?.credentialVersion !== owner.credentialVersion) fail('ACCESS_DENIED')
        const revoked = await tx.userAuthenticator.updateMany({
          where: { userId: owner.userId, ...FACTOR_FILTER },
          data: { status: 'REVOKED', revokedAt: now, revocationReasonCode: 'RECOVERY_DISABLED',
            version: { increment: 1 } }
        })
        await tx.authChallenge.updateMany({
          where: { userId: owner.userId, purposeKey: PURPOSE, status: 'VERIFIED' },
          data: { status: 'CANCELLED', cancelledAt: now, challengeTokenHash: null,
            cancellationReasonCode: 'RECOVERY_DISABLED' }
        })
        if (revoked.count > 0) await tx.credentialEvent.create({
          data: { userId: owner.userId, deviceId: owner.deviceId, sessionId: context.sessionId,
            eventType: 'AUTHENTICATOR_REVOKED', outcome: 'SUCCESS', eventCode: PURPOSE }
        })
      })
      return { state: 'DISABLED' }
    })
  }

  async verify(senderId: number, code: string): Promise<RecoveryGrant> {
    return this.withOwner(senderId, false, async owner => {
      const { factor, record } = await this.activeRecord(owner)
      const now = Date.now()
      const started = performance.now()
      const reserved = reserveRecoveryAttempt(record, now)
      if (!reserved) fail('RATE_LIMITED')
      await writeRecoveryRecord(reserved)
      const databaseStep = factor.lastUsedAt ?
        Math.floor(factor.lastUsedAt.getTime() / (RECOVERY_LIMITS.periodSeconds * 1000)) : -1
      const step = await verifyRecoveryCode(record.secret, code, now, Math.max(record.lastStep, databaseStep))
      if (step === null) fail('INVALID_CODE')

      // Consuming the TOTP in the encrypted local store before issuing a grant
      // also prevents a restored older database from reviving that time step.
      await writeRecoveryRecord(acceptRecoveryStep(reserved, step, now))
      await this.assertAnonymous(senderId)
      this.clearGrant()
      const token = newToken()
      const tokenHash = digest(token)
      const challengeId = randomUUID()
      const verifiedAt = new Date(now)
      const expiresAt = new Date(now + RECOVERY_LIMITS.grantMs)
      await owner.db.$transaction(async tx => {
        const changed = await tx.userAuthenticator.updateMany({
          where: { id: factor.id, userId: owner.userId, ...FACTOR_FILTER, version: factor.version,
            OR: [{ lastUsedAt: null }, { lastUsedAt: { lt: new Date(step * RECOVERY_LIMITS.periodSeconds * 1000) } }] },
          data: { lastUsedAt: new Date(step * RECOVERY_LIMITS.periodSeconds * 1000),
            lastVerifiedAt: verifiedAt, version: { increment: 1 } }
        })
        if (changed.count !== 1) fail('EXPIRED')
        await tx.authChallenge.updateMany({
          where: { userId: owner.userId, purposeKey: PURPOSE, status: 'VERIFIED' },
          data: { status: 'CANCELLED', cancelledAt: verifiedAt, challengeTokenHash: null,
            cancellationReasonCode: 'RECOVERY_SUPERSEDED' }
        })
        await tx.authChallenge.create({
          data: {
            id: challengeId, userId: owner.userId, deviceId: owner.deviceId,
            challengeType: 'PASSWORD_RESET', status: 'VERIFIED', purposeKey: PURPOSE,
            resourceType: 'UserAuthenticator', resourceId: factor.id,
            challengeTokenHash: tokenHash, issuedAt: verifiedAt, expiresAt, verifiedAt,
            attemptCount: reserved.attempts, maxAttempts: RECOVERY_LIMITS.maxAttempts
          }
        })
        await tx.credentialEvent.create({
          data: { userId: owner.userId, deviceId: owner.deviceId, authenticatorId: factor.id, challengeId,
            eventType: 'PASSWORD_RESET_REQUESTED', outcome: 'SUCCESS', eventCode: PURPOSE,
            credentialVersion: owner.credentialVersion }
        })
      })
      this.grant = {
        owner: binding(owner), senderId, tokenHash, factorId: factor.id,
        challengeId, deadline: started + RECOVERY_LIMITS.grantMs
      }
      this.grantTimer = setTimeout(() => this.clearGrant(), RECOVERY_LIMITS.grantMs)
      this.grantTimer.unref()
      return { token, expiresInMs: Math.max(0, Math.floor(this.grant.deadline - performance.now())) }
    })
  }

  private requireGrant(senderId: number, owner: Owner, token: string): PendingGrant {
    const grant = this.grant
    if (!grant || grant.senderId !== senderId || !sameOwner(grant.owner, owner) ||
        !matchesToken(token, grant.tokenHash) || performance.now() >= grant.deadline) fail('EXPIRED')
    return grant
  }

  async cancel(senderId: number, token: string): Promise<null> {
    const grant = this.grant
    if (!grant || grant.senderId !== senderId || !matchesToken(token, grant.tokenHash)) return null
    // Revoke memory immediately, before any I/O or competing sign-in.
    // Cancellation cannot grant access; its unguessable token and sender bind it
    // to the original request, even if the user has already signed in.
    this.clearGrant()
    const db = await connectDatabase()
    await db.authChallenge.updateMany({
      where: { id: grant.challengeId, userId: grant.owner.userId, deviceId: grant.owner.deviceId,
        purposeKey: PURPOSE, status: 'VERIFIED', challengeTokenHash: grant.tokenHash },
      data: { status: 'CANCELLED', cancelledAt: new Date(), challengeTokenHash: null,
        cancellationReasonCode: 'RECOVERY_CANCELLED' }
    })
    return null
  }

  async reset(senderId: number, request: RecoveryResetRequest): Promise<RecoveryResetResult> {
    return this.withOwner(senderId, false, async owner => {
      const grant = this.requireGrant(senderId, owner, request.token)
      const { factor } = await this.activeRecord(owner)
      if (factor.id !== grant.factorId) fail('EXPIRED')
      if (request.newPassword !== request.confirmPassword) fail('PASSWORD_POLICY')
      // Limit expensive Argon2 operations even for an otherwise valid grant.
      enforceAuthRateLimit(senderId, owner.key)
      if (await verifyPassword(request.newPassword, owner.passwordHash)) fail('SAME_PASSWORD')
      const newHash = await hashNewPassword(request.newPassword, owner.key)
      await this.assertAnonymous(senderId)
      await this.activeRecord(owner)
      if (this.requireGrant(senderId, owner, request.token) !== grant) fail('EXPIRED')
      this.clearGrant()
      const now = new Date()

      // All lasting credential changes, grant consumption and DB session
      // revocations commit together. A valid code alone never changes a password.
      await owner.db.$transaction(async tx => {
        const stillOwner = await tx.user.findFirst({
          where: { id: owner.userId, ...ownerWhere(owner.tenantId, now) },
          select: { id: true }
        })
        if (!stillOwner) fail('ACCESS_DENIED')
        const active = await tx.userAuthenticator.findFirst({
          where: { id: grant.factorId, userId: owner.userId, ...FACTOR_FILTER },
          select: { id: true }
        })
        if (!active) fail('EXPIRED')
        const consumed = await tx.authChallenge.updateMany({
          where: {
            id: grant.challengeId, userId: owner.userId, deviceId: owner.deviceId,
            challengeType: 'PASSWORD_RESET', status: 'VERIFIED', purposeKey: PURPOSE,
            resourceId: grant.factorId, challengeTokenHash: grant.tokenHash, expiresAt: { gt: now }
          },
          // Keep the verified challenge as audit evidence, erase its bearer-token hash.
          data: { challengeTokenHash: null, version: { increment: 1 } }
        })
        if (consumed.count !== 1) fail('EXPIRED')
        const changed = await tx.userCredential.updateMany({
          where: { userId: owner.userId, status: 'ACTIVE', revokedAt: null,
            hashAlgorithm: 'ARGON2ID', credentialVersion: owner.credentialVersion },
          data: {
            passwordHash: newHash, hashAlgorithm: 'ARGON2ID',
            hashParameters: { memoryCostKiB: 65_536, timeCost: 3, parallelism: 1, hashLength: 32 },
            credentialVersion: { increment: 1 }, passwordChangedAt: now, passwordSetAt: now,
            passwordExpiresAt: null, mustChangePassword: false, failedAttemptCount: 0,
            lockedUntil: null, lastVerifiedAt: now
          }
        })
        if (changed.count !== 1) fail('EXPIRED')
        const user = await tx.user.updateMany({
          where: { id: owner.userId, status: 'ACTIVE' },
          data: { failedLoginCount: 0, lockedUntil: null }
        })
        if (user.count !== 1) fail('ACCESS_DENIED')
        await tx.userSession.updateMany({
          where: { userId: owner.userId, status: 'ACTIVE' },
          data: { status: 'REVOKED', revokedAt: now, revocationReasonCode: 'PASSWORD_RESET' }
        })
        await tx.credentialEvent.create({
          data: {
            userId: owner.userId, deviceId: owner.deviceId, authenticatorId: grant.factorId,
            challengeId: grant.challengeId, eventType: 'PASSWORD_RESET_COMPLETED',
            outcome: 'SUCCESS', eventCode: PURPOSE, credentialVersion: owner.credentialVersion + 1
          }
        })
      })
      authSessionService.clearUserLocalSessions(owner.userId)
      return { username: owner.username }
    })
  }
}

export const passwordRecoveryService = new PasswordRecoveryService()
