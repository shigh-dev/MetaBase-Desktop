// src/main/modules/backup/backup.key-lifecycle.ts
import { createHash, randomUUID } from 'node:crypto'
import { decodeRecoveryKey, encodeRecoveryKey, generateRecoveryKey } from './backup.keys'
import type { BackupKeyPurpose } from '../../../shared/contracts/backup/backup-control'

export function keyGeneration(key: string): string {
  const bytes = decodeRecoveryKey(key)
  try { return createHash('sha256').update('MetaBase/backup/key-generation/v1\0').update(bytes).digest('hex') }
  finally { bytes.fill(0) }
}
interface Binding { sessionId: string; tenantId: string; userId: string; deviceId: string; credentialVersion: number }
interface Pending { binding: Binding; purpose: BackupKeyPurpose; generation: string | null; key: string; expires: number }
interface CopyGrant { binding:Binding; token:string; purpose:BackupKeyPurpose|'reveal'; generation:string|null; key:string; expires:number }
function same(a: Binding, b: Binding): boolean {
  return a.sessionId === b.sessionId && a.tenantId === b.tenantId && a.userId === b.userId && a.deviceId === b.deviceId && a.credentialVersion === b.credentialVersion
}
export class BackupKeyLifecycle {
  private copies=new Map<number,CopyGrant>()
  private copyTimers=new Map<number,ReturnType<typeof setTimeout>>()
  private clearCopy(sender:number):void{const timer=this.copyTimers.get(sender);if(timer!==undefined)clearTimeout(timer);this.copyTimers.delete(sender);this.copies.delete(sender)}
  private pending = new Map<number, Pending>()
  private timers = new Map<number, ReturnType<typeof setTimeout>>()
  private remove(id: number): void { const timer=this.timers.get(id);if(timer!==undefined)clearTimeout(timer);this.timers.delete(id);this.pending.delete(id);this.clearCopy(id) }
  private sweep(now: number): void { for (const [id, p] of this.pending) if (p.expires <= now) this.remove(id) }
  issue(sender: number, binding: Binding, purpose: BackupKeyPurpose, generation: string | null, now = Date.now()): string {
    this.sweep(now)
    const old = this.pending.get(sender)
    if (old && same(old.binding, binding) && old.purpose === purpose && old.generation === generation) return old.key
    if (this.pending.size >= 64 && !old) throw new Error('BACKUP_RATE_LIMITED')
    const bytes = generateRecoveryKey()
    try {
      const key = encodeRecoveryKey(bytes)
      this.remove(sender)
      this.pending.set(sender, { binding: { ...binding }, purpose, generation, key, expires: now + 15 * 60_000 })
      const timer=setTimeout(()=>this.remove(sender),15*60_000);timer.unref?.();this.timers.set(sender,timer)
      return key
    } finally { bytes.fill(0) }
  }
  consume(sender: number, binding: Binding, purpose: BackupKeyPurpose, key: string, confirmed: boolean, now = Date.now()): string | null {
    this.sweep(now)
    const p = this.pending.get(sender)
    if (!confirmed || !p || !same(p.binding, binding) || p.purpose !== purpose || p.key !== key) throw new Error('BACKUP_KEY_CONFIRMATION_REQUIRED')
    this.remove(sender)
    return p.generation
  }
  authorizeCopy(sender:number,binding:Binding,purpose:BackupKeyPurpose|'reveal',generation:string|null,key:string,now=Date.now()):string{
    this.sweep(now)
    const p=this.pending.get(sender)
    if(purpose!=='reveal'&&(!p||!same(p.binding,binding)||p.purpose!==purpose||p.generation!==generation||p.key!==key))throw new Error('BACKUP_KEY_CONFIRMATION_REQUIRED')
    if(purpose==='reveal'&&keyGeneration(key)!==generation)throw new Error('BACKUP_KEY_STALE')
    for(const [id,g] of this.copies)if(g.expires<=now)this.clearCopy(id)
    if(this.copies.size>=64&&!this.copies.has(sender))throw new Error('BACKUP_RATE_LIMITED')
    this.clearCopy(sender)
    const token=randomUUID(),expires=purpose==='reveal'?now+60_000:p!.expires
    this.copies.set(sender,{binding:{...binding},token,purpose,generation,key,expires})
    const timer=setTimeout(()=>this.clearCopy(sender),Math.max(0,expires-now));timer.unref?.();this.copyTimers.set(sender,timer)
    return token
  }
  copyKey(sender:number,binding:Binding,token:string,generation:string|null,now=Date.now()):string{
    this.sweep(now)
    const grant=this.copies.get(sender)
    if(!grant||grant.expires<=now||grant.token!==token||!same(grant.binding,binding)||grant.generation!==generation)throw new Error('BACKUP_COPY_EXPIRED')
    if(grant.purpose!=='reveal'){
      const p=this.pending.get(sender)
      if(!p||!same(p.binding,binding)||p.purpose!==grant.purpose||p.key!==grant.key||p.generation!==generation)throw new Error('BACKUP_COPY_EXPIRED')
    }
    return grant.key
  }
  discard(sender: number, binding: Binding): void {
    const p=this.pending.get(sender);if(p&&same(p.binding,binding))this.remove(sender)
    const grant=this.copies.get(sender);if(grant&&same(grant.binding,binding))this.clearCopy(sender)
  }
}
