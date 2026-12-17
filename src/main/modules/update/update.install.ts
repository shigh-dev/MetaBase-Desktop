// src/main/modules/update/update.install.ts
import { app, dialog, BrowserWindow } from 'electron'
import { spawn } from 'node:child_process'
import { dirname, isAbsolute } from 'node:path'
import { UpdateFault } from './update.state'
import { disconnectDatabase } from '../../database/client'
import {
  releaseInstall,
  reserveInstall,
} from '../../platform/lifecycle/maintenance.gate'
import { backupRuntime } from '../backup/backup.runtime'
import { connectRuntime } from '../connect/connect.runtime'
import { isRecoveryPending } from '../backup/recovery/recovery.gate'
import { clearPrintArtifacts } from '../printing/printing.transport'
import { RpcFault } from '../../platform/ipc/rpc-router'
let exiting = false
export function installerExiting() {
  return exiting
}
// Wait for the OS to accept the executable before terminating MetaBase.
export async function launchVerifiedInstaller(path: string): Promise<void> {
  if (process.platform !== 'win32' || !isAbsolute(path))
    throw new UpdateFault('UPDATE_INSTALL', 'INSTALLER_LAUNCH_PATH')
  await new Promise<void>((resolve, reject) => {
    const child = spawn(path, ['--updated', '/S', '--force-run'], {
      shell: false, detached: true, stdio: 'ignore',
      windowsHide: true, cwd: dirname(path)
    })
    child.once('error', () =>
      reject(new UpdateFault('UPDATE_INSTALL', 'INSTALLER_SPAWN')))
    child.once('spawn', () => { child.unref(); resolve() })
  })
}

export async function prepareInstall(
  senderId: number,
  recheck: () => Promise<void>,
  launch: () => Promise<boolean>,
) {
  if (!reserveInstall()) throw new RpcFault('UPDATE_BUSY')
  try {
    const owner = BrowserWindow.getAllWindows().find(
      window => !window.isDestroyed() && window.webContents.id === senderId
    )
    if (!owner || owner.webContents.id !== senderId)
      throw new RpcFault('ACCESS_DENIED')
    await backupRuntime.checkUpdateIdle()
    if (isRecoveryPending() || connectRuntime.updateBusy())
      throw new RpcFault('UPDATE_BUSY')
    await recheck()
    if (isRecoveryPending() || connectRuntime.updateBusy())
      throw new RpcFault('UPDATE_BUSY')
  } catch (e) {
    releaseInstall()
    if (e instanceof Error && e.message === 'UPDATE_BUSY')
      throw new RpcFault('UPDATE_BUSY')
    throw e
  }
  // No new activity is admitted from here. Recover stopped services by relaunching
  // this build if final verification or shutdown fails.
  setImmediate(() => {
    void (async () => {
      try {
        await connectRuntime.stop()
        await backupRuntime.stop()
        clearPrintArtifacts()
        await disconnectDatabase()
        if (!(await launch())) throw Error('UPDATE_INSTALL')
      } catch {
        dialog.showErrorBox(
          'MetaBase',
          'Update failed. MetaBase will restart.\nبه‌روزرسانی انجام نشد. برنامه دوباره اجرا می‌شود.\nاوسمهالول ناکام شول. پروګرام بیا پیلېږي.',
        )
        app.relaunch()
      } finally {
        exiting = true
        app.quit()
      }
    })()
  })
}
