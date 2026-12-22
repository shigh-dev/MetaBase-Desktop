import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { FACTORY_RESET_GRANT_MS, FACTORY_RESET_COOLDOWN_MS } from '../../../shared/contracts/factory-reset'
import type { FactoryResetError, FactoryResetGrant } from '../../../shared/contracts/factory-reset'

export class FactoryResetFault extends Error {
  constructor(readonly code: FactoryResetError) { super(code); this.name = 'FactoryResetFault' }
}
export interface ResetBinding {
  senderId: number
  sessionId: string
  userId: string
  tenantId: string
  deviceId: string
  credentialVersion: number
  factorId: string
  factorVersion: number
}
const digest = (token: string): Buffer => createHash('sha256').update('metabase-factory-reset-v1\0').update(token).digest()
const fields: readonly (keyof ResetBinding)[] = ['senderId','sessionId','userId','tenantId','deviceId','credentialVersion','factorId','factorVersion']
export function assertResetCooldown(passwordAt: Date, factorAt: Date | null, now = Date.now()): void {
  const last = Math.max(passwordAt.getTime(), factorAt?.getTime() ?? Infinity)
  if (!Number.isFinite(last) || now - last < FACTORY_RESET_COOLDOWN_MS) throw new FactoryResetFault('COOLDOWN')
}
export class ResetChallenge {
  private pending: { binding: ResetBinding; hash: Buffer; deadline: number } | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  constructor(private readonly clock = () => performance.now()) {}
  clear(): void { clearTimeout(this.timer); this.timer = undefined; this.pending = null }
  issue(binding: ResetBinding): FactoryResetGrant {
    this.clear()
    const token = randomBytes(32).toString('hex')
    this.pending = { binding: { ...binding }, hash: digest(token), deadline: this.clock() + FACTORY_RESET_GRANT_MS }
    this.timer = setTimeout(() => this.clear(), FACTORY_RESET_GRANT_MS)
    this.timer.unref()
    return { token, expiresInMs: FACTORY_RESET_GRANT_MS }
  }
  take(binding: ResetBinding, token: string): void {
    const p = this.pending
    if (!p || this.clock() >= p.deadline || !/^[a-f0-9]{64}$/.test(token) ||
        !timingSafeEqual(p.hash, digest(token)) || fields.some(k => p.binding[k] !== binding[k]))
      throw new FactoryResetFault('EXPIRED')
    this.clear()
  }
  cancel(senderId: number, token: string): void {
    if (this.pending?.binding.senderId === senderId && /^[a-f0-9]{64}$/.test(token) &&
        timingSafeEqual(this.pending.hash, digest(token))) this.clear()
  }
}
