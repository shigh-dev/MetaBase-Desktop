// src/main/modules/update/update.download.ts
import { app } from 'electron'
import { mkdtemp, open, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { artifact } from './update.config'
import { installerUrl } from './update.release'
import { verifyInstaller, type Release } from './update.integrity'
import { openNodeResponse } from './update.transport'
import { UpdateFault, safeCode } from './update.state'

export interface DownloadedInstaller { path: string; cleanup?: () => Promise<void> }

// Independent full-file fallback. Every byte is bounded by the signed size.
// Never reuse partially written files, or write to the database directory.
export async function downloadFull(
  release: Release, signal: AbortSignal,
  onProgress: (transferred: number, speed: number) => void
): Promise<DownloadedInstaller> {
  signal.throwIfAborted()
  const folder = await mkdtemp(join(app.getPath('temp'), 'metabase-update-'))
  const path = join(folder, artifact(release.version))
  const cleanup = () => rm(folder, { recursive: true, force: true })
  const controller = new AbortController()
  const abort = () => controller.abort(signal.reason)
  signal.addEventListener('abort', abort, { once: true })
  if (signal.aborted) abort()
  let timer: ReturnType<typeof setTimeout> | undefined
  function arm() {
    clearTimeout(timer)
    timer = setTimeout(() => controller.abort(
      new UpdateFault('UPDATE_TIMEOUT', 'FULL_DOWNLOAD_IDLE_TIMEOUT')), 60000)
  }
  try {
    arm()
    const response = await openNodeResponse(installerUrl(release).href, controller.signal)
    const reader = response.body!.getReader()
    const hash = createHash('sha512')
    const file = await open(path, 'wx', 0o600)
    let bytes = 0
    let last = performance.now(), previous = 0
    try {
      for (;;) {
        controller.signal.throwIfAborted()
        let result: ReadableStreamReadResult<Uint8Array>
        try { result = await reader.read() }
        catch (e) {
          if (controller.signal.aborted) throw controller.signal.reason
          throw new UpdateFault('UPDATE_OFFLINE', 'FULL_BODY_' + safeCode(e))
        }
        if (result.done) break
        arm()
        const chunk = Buffer.from(result.value)
        bytes += chunk.length
        if (bytes > release.size)
          throw new UpdateFault('UPDATE_INVALID', 'INSTALLER_SIZE_EXCEEDED')
        hash.update(chunk)
        for (let offset = 0; offset < chunk.length;) {
          controller.signal.throwIfAborted()
          const { bytesWritten } = await file.write(chunk, offset, chunk.length - offset)
          if (!bytesWritten) throw new UpdateFault('UPDATE_STORAGE', 'INSTALLER_WRITE')
          offset += bytesWritten
        }
        const now = performance.now()
        if (now - last >= 250 || bytes === release.size) {
          onProgress(bytes, Math.round((bytes - previous) * 1000 / Math.max(1, now - last)))
          last = now; previous = bytes
        }
      }
      controller.signal.throwIfAborted()
      if (bytes !== release.size || hash.digest('base64') !== release.sha512)
        throw new UpdateFault('UPDATE_INVALID', 'INSTALLER_HASH_OR_SIZE')
      await file.sync()
    } finally {
      void reader.cancel().catch(() => undefined)
      await file.close()
    }
    await verifyInstaller(path, release)
    signal.throwIfAborted()
    return { path, cleanup }
  } catch (e) {
    controller.abort()
    await cleanup().catch(() => undefined)
    throw e
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
  }
}
