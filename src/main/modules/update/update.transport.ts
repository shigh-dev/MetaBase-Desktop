// src/main/modules/update/update.transport.ts
import { net } from 'electron'
import { UpdateFault, safeCode } from './update.state'

export const MAX_MANIFEST_BYTES = 32768
const MAX_REDIRECTS = 6
const HOSTS = new Set([
  'github.com',
  'release-assets.githubusercontent.com',
  'objects.githubusercontent.com',
  'github-releases.githubusercontent.com'
])

export function trustedUrl(value: string | URL): URL {
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' && !url.username && !url.password &&
        !url.port && !url.hash && HOSTS.has(url.hostname)) return url
  } catch { /* Invalid URL. */ }
  throw new UpdateFault('UPDATE_INVALID', 'UNTRUSTED_REDIRECT')
}
function statusFault(status: number, transport: string): UpdateFault {
  return new UpdateFault(status === 404 ? 'UPDATE_MISSING' : 'UPDATE_REMOTE',
    transport + '_HTTP_' + status)
}
const headers = {
  Accept: 'application/octet-stream, application/json',
  'Cache-Control': 'no-cache',
  'User-Agent': 'MetaBase-Desktop-Updater'
}
const redirects = new Set([301, 302, 303, 307, 308])

// Node fetch uses real HTTP Location headers. No dependence on Electron Response.url.
export async function openNodeResponse(
  initial: string,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch
): Promise<Response> {
  let url = trustedUrl(initial)
  for (let count = 0; count <= MAX_REDIRECTS; count++) {
    let response: Response
    try {
      response = await fetcher(url, {
        method: 'GET', redirect: 'manual', credentials: 'omit',
        cache: 'no-store', headers, signal
      })
    } catch (e) {
      if (signal.aborted) throw signal.reason
      throw new UpdateFault('UPDATE_OFFLINE', 'NODE_' + safeCode(e))
    }
    if (redirects.has(response.status)) {
      const location = response.headers.get('location')
      await response.body?.cancel().catch(() => undefined)
      if (!location || count === MAX_REDIRECTS)
        throw new UpdateFault('UPDATE_INVALID', 'REDIRECT_LIMIT_OR_LOCATION')
      try { url = trustedUrl(new URL(location, url)) }
      catch { throw new UpdateFault('UPDATE_INVALID', 'UNTRUSTED_REDIRECT') }
      continue
    }
    if (response.status !== 200 || !response.body) {
      await response.body?.cancel().catch(() => undefined)
      throw statusFault(response.status, 'NODE')
    }
    return response
  }
  throw new UpdateFault('UPDATE_INVALID', 'REDIRECT_LIMIT')
}

async function nodeManifest(url: string): Promise<string> {
  const controller = new AbortController()
  const timer = setTimeout(() =>
    controller.abort(new UpdateFault('UPDATE_TIMEOUT', 'NODE_MANIFEST_TIMEOUT')), 20000)
  try {
    const response = await openNodeResponse(url, controller.signal)
    const reader = response.body!.getReader()
    const chunks: Buffer[] = []
    let size = 0
    try {
      for (;;) {
        const {value, done} = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > MAX_MANIFEST_BYTES)
          throw new UpdateFault('UPDATE_INVALID', 'MANIFEST_TOO_LARGE')
        chunks.push(Buffer.from(value))
      }
    } catch (e) {
      if (controller.signal.aborted) throw controller.signal.reason
      if (e instanceof UpdateFault) throw e
      throw new UpdateFault('UPDATE_OFFLINE', 'NODE_BODY_' + safeCode(e))
    } finally {
      // Abort/cancel only this bounded response; never hold a socket open.
      void reader.cancel().catch(() => undefined)
    }
    if (!size) throw new UpdateFault('UPDATE_INVALID', 'MANIFEST_EMPTY')
    return Buffer.concat(chunks, size).toString('utf8')
  } finally { clearTimeout(timer) }
}

// Chromium transport supports system proxy/cert configuration as a fallback.
export function electronManifest(url: string): Promise<string> {
  trustedUrl(url)
  return new Promise((resolve, reject) => {
    let request: Electron.ClientRequest
    try {
      request = net.request({
        url, method: 'GET', redirect: 'manual', credentials: 'omit',
        bypassCustomProtocolHandlers: true, headers, cache: 'no-store'
      })
    } catch (e) {
      reject(new UpdateFault('UPDATE_OFFLINE', 'CHROMIUM_START_' + safeCode(e)))
      return
    }
    let settled = false, count = 0, size = 0
    const chunks: Buffer[] = []
    const timer = setTimeout(() =>
      fail(new UpdateFault('UPDATE_TIMEOUT', 'CHROMIUM_MANIFEST_TIMEOUT')), 20000)
    function fail(error: UpdateFault) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(error)
      try { request.abort() } catch { /* Already closed. */ }
    }
    request.on('redirect', (_status, method, destination) => {
      if (settled) return
      try {
        if (++count > MAX_REDIRECTS || method.toUpperCase() !== 'GET')
          throw new UpdateFault('UPDATE_INVALID', 'CHROMIUM_REDIRECT_LIMIT')
        trustedUrl(destination)
        request.followRedirect()
      } catch (e) {
        fail(e instanceof UpdateFault ? e :
          new UpdateFault('UPDATE_OFFLINE', 'CHROMIUM_REDIRECT_' + safeCode(e)))
      }
    })
    request.on('response', response => {
      response.on('error', e => fail(new UpdateFault('UPDATE_OFFLINE', 'CHROMIUM_BODY_' + safeCode(e))))
      response.on('aborted', () => fail(new UpdateFault('UPDATE_OFFLINE', 'CHROMIUM_BODY_ABORTED')))
      if (settled) return
      if (response.statusCode !== 200) {
        fail(statusFault(response.statusCode, 'CHROMIUM'))
        return
      }
      response.on('end', () => {
        if (settled) return
        if (!size) {
          fail(new UpdateFault('UPDATE_INVALID', 'MANIFEST_EMPTY'))
          return
        }
        settled = true
        clearTimeout(timer)
        resolve(Buffer.concat(chunks, size).toString('utf8'))
      })
      response.on('data', chunk => {
        if (settled) return
        size += chunk.length
        if (size > MAX_MANIFEST_BYTES) {
          fail(new UpdateFault('UPDATE_INVALID', 'MANIFEST_TOO_LARGE'))
          return
        }
        chunks.push(Buffer.from(chunk))
      })
    })
    request.on('error', e => fail(new UpdateFault('UPDATE_OFFLINE', 'CHROMIUM_' + safeCode(e))))
    request.on('abort', () => fail(new UpdateFault('UPDATE_OFFLINE', 'CHROMIUM_ABORTED')))
    request.on('close', () => fail(new UpdateFault('UPDATE_OFFLINE', 'CHROMIUM_CLOSED')))
    try { request.end() } catch (e) {
      fail(new UpdateFault('UPDATE_OFFLINE', 'CHROMIUM_END_' + safeCode(e)))
    }
  })
}
export async function fetchManifest(url: string): Promise<string> {
  try { return await nodeManifest(url) }
  catch (e) {
    if (!(e instanceof UpdateFault) ||
        !['UPDATE_OFFLINE', 'UPDATE_TIMEOUT', 'UPDATE_REMOTE'].includes(e.code)) throw e
    try { return await electronManifest(url) }
    catch (fallback) {
      if (!(fallback instanceof UpdateFault)) throw fallback
      if (fallback.code === 'UPDATE_INVALID' || fallback.code === 'UPDATE_MISSING') throw fallback
      // Preserve both transport failure identifiers for support.
      throw new UpdateFault(fallback.code, (e.detail + '_THEN_' + fallback.detail).slice(0, 120))
    }
  }
}
