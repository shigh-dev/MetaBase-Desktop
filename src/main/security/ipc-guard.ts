
// src/main/security/ipc-guard.ts

import { app, BrowserWindow, ipcMain } from 'electron'
import type {
  IpcMainEvent,
  IpcMainInvokeEvent,
  WebContents
} from 'electron'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const trustedWebContents = new Set<WebContents>()

type IpcEvent = IpcMainEvent | IpcMainInvokeEvent

type ProtectedIpcHandler = (
  event: IpcMainInvokeEvent,
  ...args: unknown[]
) => unknown | Promise<unknown>

function isTrustedRendererUrl(value: string): boolean {
  try {
    const actual = new URL(value)
    const devUrl = !app.isPackaged
      ? process.env['ELECTRON_RENDERER_URL']
      : undefined

    if (devUrl) {
      const expected = new URL(devUrl)

      if (
        expected.protocol !== 'http:' &&
        expected.protocol !== 'https:'
      ) {
        return false
      }

      actual.hash = ''
      expected.hash = ''

      return actual.href === expected.href
    }

    if (actual.protocol !== 'file:' || actual.search) {
      return false
    }

    const expectedFile = resolve(
      app.getAppPath(),
      'out',
      'renderer',
      'index.html'
    )

    return resolve(fileURLToPath(actual)) === expectedFile
  } catch {
    return false
  }
}

export function registerTrustedIpcWindow(
  window: BrowserWindow
): () => void {
  if (window.isDestroyed() || window.webContents.isDestroyed()) {
    throw new Error('IPC_WINDOW_UNAVAILABLE')
  }

  const contents = window.webContents

  trustedWebContents.add(contents)

  const cleanup = (): void => {
    trustedWebContents.delete(contents)
  }

  contents.once('destroyed', cleanup)

  return (): void => {
    trustedWebContents.delete(contents)
    contents.removeListener('destroyed', cleanup)
  }
}

export function assertTrustedIpcSender(event: IpcEvent): void {
  const sender = event.sender

  if (
    sender.isDestroyed() ||
    !trustedWebContents.has(sender)
  ) {
    throw new Error('IPC_ACCESS_DENIED')
  }

  const window = BrowserWindow.fromWebContents(sender)

  if (
    !window ||
    window.isDestroyed() ||
    window.webContents !== sender
  ) {
    throw new Error('IPC_ACCESS_DENIED')
  }

  const frame = event.senderFrame

  if (!frame || frame !== sender.mainFrame) {
    throw new Error('IPC_ACCESS_DENIED')
  }

  if (
    !isTrustedRendererUrl(frame.url) ||
    !isTrustedRendererUrl(sender.getURL())
  ) {
    throw new Error('IPC_ACCESS_DENIED')
  }
}

export function registerProtectedIpcHandler(
  channel: `metabase:${string}`,
  handler: ProtectedIpcHandler
): void {
  ipcMain.handle(channel, (event, ...args: unknown[]) => {
    assertTrustedIpcSender(event)

    return handler(event, ...args)
  })
}
