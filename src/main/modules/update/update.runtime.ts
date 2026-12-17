// src/main/modules/update/update.runtime.ts
import { app } from 'electron'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { NsisUpdater, CancellationToken } from 'electron-updater'
import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import type { UpdateState } from '../../../shared/contracts/update/update'
import { compareVersion, getSignedRelease, providerFor } from './update.release'
import { diagnostic, failure, snapshot, UpdateFault } from './update.state'
import { verifyInstaller, type Release } from './update.integrity'
import { prepareInstall, launchVerifiedInstaller } from './update.install'
import { authorizeUpdate } from './update.access'
import { publicKey } from './update.config'
import { downloadFull, type DownloadedInstaller } from './update.download'

class WindowsUpdater extends NsisUpdater {
  get downloadedPath() { return this.installerPath }
}

class Runtime {
  private release?: Release
  private downloaded?: DownloadedInstaller
  private token?: CancellationToken
  private abort?: AbortController
  private state: UpdateState = { phase: 'idle', current: app.getVersion() }

  status() { return snapshot(this.state) }

  private failed(e: unknown, stage: string) {
    const error = failure(e)
    const detail = diagnostic(e, stage)
    console.warn('[MetaBase] Update failure:', error, detail)
    this.state = { ...this.state, phase: 'error', error, detail }
  }

  check() {
    if (['checking', 'downloading', 'verifying', 'installing'].includes(this.state.phase))
      return this.status()
    const old = this.downloaded
    this.downloaded = undefined
    this.release = undefined
    this.state = { phase: 'checking', current: app.getVersion() }
    void (async () => {
      await old?.cleanup?.().catch(() => undefined)
      if (String(publicKey) === 'UNCONFIGURED')
        throw new UpdateFault('UPDATE_CONFIG', 'RELEASE_KEY')
      const release = await getSignedRelease()
      const current = app.getVersion()
      const newer = compareVersion(release.version, current) > 0
      this.release = newer ? release : undefined
      this.state = {
        phase: newer ? 'available' : 'current', current,
        latest: release.version, notes: newer ? release.notes : undefined,
        size: newer ? release.size : undefined
      }
    })().catch(e => this.failed(e, 'CHECK'))
    return this.status()
  }

  private progress(release: Release, transferred: number, speed: number) {
    if (this.state.phase !== 'downloading') return
    const bytes = Math.min(release.size, Math.max(0, Math.floor(Number.isFinite(transferred) ? transferred : 0)))
    this.state.transferred = bytes
    this.state.percent = Math.min(99, Math.floor(bytes * 100 / release.size))
    this.state.speed = Math.max(0, Math.floor(Number.isFinite(speed) ? speed : 0))
  }

  private async engineDownload(release: Release, token: CancellationToken) {
    const engine = new WindowsUpdater({
      provider: 'custom', updateProvider: providerFor(release)
    })
    engine.autoDownload = false
    engine.autoInstallOnAppQuit = false
    engine.allowDowngrade = false
    engine.allowPrerelease = false
    engine.disableWebInstaller = true
    engine.logger = null
    // Rejections are handled by the awaited operations, not by an unhandled EventEmitter event.
    engine.on('error', () => undefined)
    engine.on('download-progress', p =>
      this.progress(release, p.transferred, p.bytesPerSecond))
    const result = await engine.checkForUpdates()
    if (token.cancelled) throw new UpdateFault('UPDATE_BUSY', 'DOWNLOAD_CANCELLED')
    if (!result?.isUpdateAvailable || result.updateInfo.version !== release.version)
      throw new UpdateFault('UPDATE_INTERNAL', 'ENGINE_VERSION_MISMATCH')
    const files = await engine.downloadUpdate(token)
    const path = files[0]
    if (files.length !== 1 || !path || path !== engine.downloadedPath)
      throw new UpdateFault('UPDATE_INVALID', 'INSTALLER_PATH_MISMATCH')
    return { path }
  }

  download() {
    const release = this.release
    if (this.state.phase !== 'available' || !release ||
        compareVersion(release.version, app.getVersion()) <= 0)
      throw new RpcFault('UPDATE_BUSY')
    const token = this.token = new CancellationToken()
    const controller = this.abort = new AbortController()
    this.state = { ...this.state, phase: 'downloading', percent: 0, transferred: 0,
      speed: 0, error: undefined, detail: undefined }
    void (async () => {
      let downloaded: DownloadedInstaller | undefined
      try {
        try { downloaded = await this.engineDownload(release, token) }
        catch (e) {
          if (controller.signal.aborted || token.cancelled) throw e
          const code = failure(e)
          if (!['UPDATE_OFFLINE', 'UPDATE_TIMEOUT', 'UPDATE_REMOTE'].includes(code)) throw e
          // Never bypass a configured Windows Authenticode publisher policy.
          const policy = await readFile(join(process.resourcesPath, 'app-update.yml'), 'utf8')
          if (/^\s*publisherName\s*:/m.test(policy)) throw e
          console.warn('[MetaBase] Update engine download fallback:', diagnostic(e, 'ENGINE'))
          this.state.percent = 0
          this.state.transferred = 0
          this.state.speed = 0
          downloaded = await downloadFull(release, controller.signal,
            (bytes, speed) => this.progress(release, bytes, speed))
        }
        if (controller.signal.aborted || token.cancelled) throw Error('DOWNLOAD_CANCELLED')
        this.state.phase = 'verifying'
        await verifyInstaller(downloaded.path, release)
        if (controller.signal.aborted || token.cancelled) throw Error('DOWNLOAD_CANCELLED')
        this.downloaded = downloaded
        this.state = { ...this.state, phase: 'ready', percent: 100,
          transferred: release.size, speed: 0 }
      } catch (e) {
        await downloaded?.cleanup?.().catch(() => undefined)
        if (controller.signal.aborted || token.cancelled) {
          this.state = { ...this.state, phase: 'available', percent: 0, transferred: 0, speed: 0 }
        } else this.failed(e, 'DOWNLOAD')
      } finally {
        this.token = undefined
        this.abort = undefined
      }
    })()
    return this.status()
  }
  cancel() {
    if (this.state.phase === 'downloading' || this.state.phase === 'verifying') {
      this.abort?.abort()
      this.token?.cancel()
    }
    return this.status()
  }
  async install(ctx: RpcContext) {
    const release = this.release, downloaded = this.downloaded
    if (!release || !downloaded || this.state.phase !== 'ready' ||
        compareVersion(release.version, app.getVersion()) <= 0)
      throw new RpcFault('UPDATE_BUSY')
    this.state = { ...this.state, phase: 'installing', error: undefined, detail: undefined }
    try {
      await prepareInstall(ctx.senderId, async () => {
        await verifyInstaller(downloaded.path, release)
        await authorizeUpdate(ctx)
      }, async () => {
        await verifyInstaller(downloaded.path, release)
        await launchVerifiedInstaller(downloaded.path)
        return true
      })
    } catch (e) {
      this.state.phase = 'ready'
      if (e instanceof RpcFault) throw e
      this.failed(e, 'INSTALL')
    }
    return this.status()
  }
}
export const updateRuntime = new Runtime()
