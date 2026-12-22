import { app, dialog, session } from 'electron'
import { join } from 'node:path'
import { connectDatabase, disconnectDatabase, fenceDatabaseForReset } from '../../database/client'
import { isEmptyInstallation } from '../../database/installation-state'
import { getDatabasePath, getSecurityDirectory } from '../../database/paths'
import { readProtectedJson, writeProtectedJson } from '../backup/backup.protector'
import { assertFreshResetSchema } from '../../database/bootstrap'
import { reserveFactoryReset, releaseFactoryReset } from '../../platform/lifecycle/maintenance.gate'
import { backupRuntime } from '../backup/backup.runtime'
import { connectRuntime } from '../connect/connect.runtime'
import { updateRuntime } from '../update/update.runtime'
import { inspectionBusy } from '../backup/recovery/recovery.inspection'
import { isRecoveryPending } from '../backup/recovery/recovery.gate'
import { getExistingInstallationIdentity, getRegistrationSeal } from '../registration/registration.security'
import { passwordRecoveryService } from '../password-recovery/password-recovery.service'
import { clearPrintArtifacts } from '../printing/printing.transport'
import { FactoryResetFault, ResetChallenge, type ResetBinding } from './factory-reset.security'
import { assertDirectoryChain, assertNoRecovery, markerPath, statPresent, type ResetIdentity, type ResetRoots } from './factory-reset.paths'
import { validateWipe } from './factory-reset.wipe'
import { finishPendingReset, queueReset, type ResetJournalIO } from './factory-reset.journal'
import type { FactoryResetCommit, FactoryResetGrant, FactoryResetQueued } from '../../../shared/contracts/factory-reset'

const challenge = new ResetChallenge()
const journalIO: ResetJournalIO = {supported:process.platform==='win32',read:readProtectedJson,write:writeProtectedJson}
function resetRoots(): ResetRoots {
  return {database:getDatabasePath(),security:getSecurityDirectory(),userData:app.getPath('userData'),
    appData:app.getPath('appData'),development:!app.isPackaged}
}
// Chromium owns these storage directories; check for accidentally placed
// external backups or unsafe links before asking Electron to clear its stores.
async function assertSessionStorageSafe(): Promise<void> {
  const root = app.getPath('sessionData')
  await validateWipe(['Cache','Code Cache','GPUCache','Local Storage','Session Storage','IndexedDB',
    'Service Worker','WebStorage','File System','shared_proto_db','databases','blob_storage','Network']
    .map(name=>({path:join(root,name),kind:'tree' as const})))
}
async function assertIdle(): Promise<void> {
  if (isRecoveryPending() || inspectionBusy() || connectRuntime.updateBusy() ||
      ['checking','downloading','verifying','installing'].includes(updateRuntime.status().phase))
    throw new FactoryResetFault('BUSY')
  try { await backupRuntime.checkUpdateIdle() } catch { throw new FactoryResetFault('BUSY') }
  if (isRecoveryPending() || inspectionBusy() || connectRuntime.updateBusy()) throw new FactoryResetFault('BUSY')
}

async function identityFor(proof: ResetBinding): Promise<ResetIdentity> {
  const db = await connectDatabase()
  const seal = await getRegistrationSeal()
  const identity = await getExistingInstallationIdentity()
  if (!seal || seal.tenantId !== proof.tenantId || seal.deviceId !== proof.deviceId ||
      identity.deviceId !== proof.deviceId) throw new FactoryResetFault('ACCESS_DENIED')
  const ids = await db.mediaAsset.findMany({
    where: { ownerUserId: proof.userId, originDeviceId: proof.deviceId },
    select:{id:true}, take:5001
  })
  if (ids.length > 5000) throw new FactoryResetFault('UNSAFE_STORAGE')
  return { tenantId:proof.tenantId,deviceId:proof.deviceId,installationHash:identity.installationIdHash,
    deviceFingerprint:identity.publicKeyFingerprint,profileIds:ids.map(row=>row.id) }
}

function restartAfterCommit(): void {
  // No renderer action can cancel a durably authorized reset. The next process
  // owns deletion; never delete a SQLite file in the process that used it.
  setImmediate(() => {
    void (async () => {
      const timeout = setTimeout(() => {
        try { app.relaunch() } finally { app.exit(0) }
      }, 20_000)
      timeout.unref()
      try {
        await connectRuntime.stop()
        await backupRuntime.stop()
        clearPrintArtifacts()
        await disconnectDatabase()
      } catch { console.warn('[MetaBase] Factory reset shutdown incomplete; restart will resume') }
      finally {
        clearTimeout(timeout)
        try { app.relaunch() } finally { app.exit(0) }
      }
    })()
  })
}

export const factoryResetService = {
  async begin(senderId: number, password: string): Promise<FactoryResetGrant> {
    if (process.platform !== 'win32') throw new FactoryResetFault('UNAVAILABLE')
    const proof = await passwordRecoveryService.beginFactoryReset(senderId,password)
    return challenge.issue(proof)
  },
  cancel(senderId: number, token: string): null { challenge.cancel(senderId,token); return null },
  async commit(senderId: number, request: FactoryResetCommit): Promise<FactoryResetQueued> {
    if (!reserveFactoryReset()) throw new FactoryResetFault('BUSY')
    let committed = false
    try {
      await assertIdle()
      const roots = resetRoots()
      if (!await assertDirectoryChain(roots.security) || await statPresent(markerPath(roots)))
        throw new FactoryResetFault('UNSAFE_STORAGE')
      await assertNoRecovery(roots)
      await passwordRecoveryService.authorizeFactoryReset(senderId,request.code,
        proof => challenge.take(proof,request.token), async (proof,reauthorize) => {
          const identity = await identityFor(proof)
          await assertIdle()
          await queueReset(roots,identity,journalIO,async()=>{
            // Rehearse complete bundled migrations before committing irreversible work.
            try { assertFreshResetSchema() } catch { throw new FactoryResetFault('SCHEMA_MISMATCH') }
            await assertSessionStorageSafe()
            await reauthorize()
            await assertIdle()
          })
          committed = true
        })
      return {state:'RESTART_REQUIRED'}
    } finally {
      if (committed) { fenceDatabaseForReset(); restartAfterCommit() }
      else releaseFactoryReset()
      // If a later synchronous operation fails after the durable commit, never
      // unblock the current process or acknowledge a cancelled reset.
    }
  }
}

/** Called before restore handlers, IPC registration or creating any window. */
export async function completeFactoryResetAtStartup(): Promise<void> {
  try {
    await finishPendingReset(resetRoots(), journalIO, async () => {
      // Electron's own storage/cache for this app; not arbitrary filesystem paths.
      await assertSessionStorageSafe()
      await session.defaultSession.clearStorageData()
      await session.defaultSession.clearCache()
      const db = await connectDatabase()
      try {
        if (!await db.$transaction(tx=>isEmptyInstallation(tx))) throw new FactoryResetFault('SCHEMA_MISMATCH')
      } finally { await disconnectDatabase() }
    })
  } catch (error) {
    console.error('[MetaBase] Factory reset startup blocked', {name:error instanceof Error?error.name:'Unknown'})
    dialog.showErrorBox('MetaBase',
      'Factory reset could not finish. Close other programs using MetaBase files, then start MetaBase again. Do not remove the reset journal.\n\nبازنشانی کامل نشد؛ برنامه‌های دیگر را که از فایل‌های MetaBase استفاده می‌کنند ببندید و دوباره اجرا کنید. نشانگر بازنشانی را حذف نکنید.\n\nفابریکوي بیا تنظیم بشپړ نه شو؛ نور پروګرامونه وتړئ او MetaBase بیا پرانیزئ.')
    throw error
  }
}
