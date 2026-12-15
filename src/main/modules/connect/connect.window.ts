// src/main/modules/connect/connect.window.ts
import { app, BrowserWindow, nativeTheme } from 'electron'
import { resolve } from 'node:path'
import { registerBranchIpcWindow } from '../../security/ipc-guard'
import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import { onRecoveryPending, isRecoveryPending } from '../backup/recovery/recovery.gate'
import type { AuthenticatedContext } from '../auth/auth.session'
import { bindConnectSession } from './connect.session'
import { assertConnectSession } from './connect.auth'
import { connectRuntime } from './connect.runtime'
import { addBranchWindow, findBranchWindow, type BranchWindowSession } from './connect.window-session'
import { BRANCH_WORKSPACE_ROUTE } from '../../../shared/contracts/connect/connect.workspace'

const opening = new Set<number>()
export async function openBranchWorkspace(ctx: RpcContext, actor: AuthenticatedContext, peerId: string): Promise<{ opened: true }> {
  if (opening.has(ctx.senderId)) throw new RpcFault('BUSY')
  opening.add(ctx.senderId)
  try {
    const parent = BrowserWindow.getAllWindows().find(w => !w.isDestroyed() && w.webContents.id === ctx.senderId)
    if (!parent || parent.webContents.isDestroyed()) throw new RpcFault('ACCESS_DENIED')
    const binding = bindConnectSession(ctx.senderId, actor)
    await assertConnectSession(binding)
    const status = await connectRuntime.status(ctx.senderId, actor)
    const peer = status.peers.find(p => p.peerId === peerId && p.role === 'owner')
    if (!peer?.requestId || status.health?.some(h => h.peerId === peerId && h.state === 'denied')) throw new RpcFault('ACCESS_DENIED')
    const relationship = { pairedAt: peer.pairedAt, requestId: peer.requestId }
    const existing = findBranchWindow(ctx.senderId, peerId)
    if (existing) {
      if (existing.binding.sessionId === binding.sessionId && existing.relationship.pairedAt === relationship.pairedAt && existing.relationship.requestId === relationship.requestId) {
        await existing.authorize()
        if (existing.window.isDestroyed()) throw new RpcFault('ACCESS_DENIED')
        if (existing.window.isMinimized()) existing.window.restore()
        existing.window.show(); existing.window.focus()
        return { opened: true }
      }
      existing.window.destroy()
    }
    await connectRuntime.workspaceInfo(ctx.senderId, actor, peerId, relationship)
    await assertConnectSession(binding)
    if (parent.isDestroyed() || parent.webContents.isDestroyed()) throw new RpcFault('ACCESS_DENIED')
    if (isRecoveryPending()) throw new RpcFault('BUSY')
    const win = new BrowserWindow({
      parent, modal: false, title: `MetaBase — ${peer.label}`,
      width: 1120, height: 760, minWidth: 480, minHeight: 520, show: false,
      autoHideMenuBar: true, backgroundColor: nativeTheme.shouldUseDarkColors ? '#0d1422' : '#f4f7fb',
      webPreferences: {
        preload: resolve(app.getAppPath(), 'out', 'preload', 'index.js'),
        nodeIntegration: false, nodeIntegrationInWorker: false, nodeIntegrationInSubFrames: false,
        contextIsolation: true, sandbox: true, webSecurity: true, webviewTag: false
      }
    })
    const authorize = async (): Promise<void> => {
      if (win.isDestroyed() || parent.isDestroyed() || parent.webContents.isDestroyed()) throw new RpcFault('ACCESS_DENIED')
      await assertConnectSession(binding)
      const current = await connectRuntime.status(binding.senderId, actor)
      const p = current.peers.find(v => v.peerId === peerId)
      if (!p || p.role !== 'owner' || p.pairedAt !== relationship.pairedAt || p.requestId !== relationship.requestId ||
          current.health?.some(h => h.peerId === peerId && h.state === 'denied') || win.isDestroyed() || parent.isDestroyed()) throw new RpcFault('ACCESS_DENIED')
    }
    let unregister = (): void => {}
    let unbind = (): void => {}
    let unsubscribeRecovery = (): void => {}
    let timer: ReturnType<typeof setTimeout> | undefined
    const close = (): void => { if (!win.isDestroyed()) win.destroy() }
    const cleanup = (): void => {
      if (timer) clearTimeout(timer)
      unregister(); unbind(); unsubscribeRecovery()
      parent.removeListener('closed', close)
    }
    win.once('closed', cleanup)
    try {
      const entry: BranchWindowSession = { window: win, parent, binding, actor, peerId, relationship, authorize }
      unbind = addBranchWindow(entry)
      unregister = registerBranchIpcWindow(win, authorize)
      parent.once('closed', close)
      unsubscribeRecovery = onRecoveryPending(close)
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      win.webContents.on('will-navigate', e => e.preventDefault())
      win.webContents.on('will-redirect', e => e.preventDefault())
      win.webContents.on('render-process-gone', close)
      const monitor = (): void => {
        if (win.isDestroyed()) return
        timer = setTimeout(() => {
          void authorize().then(monitor).catch(error => {
            if (error instanceof RpcFault && error.code === 'BUSY') monitor()
            else close()
          })
        }, 3000)
        timer.unref()
      }
      monitor()
      win.once('ready-to-show', () => { void authorize().then(()=>{if(!win.isDestroyed())win.show()}).catch(close) })
      const devUrl = !app.isPackaged ? process.env['ELECTRON_RENDERER_URL'] : undefined
      if (devUrl) {
        const url = new URL(devUrl); url.hash = BRANCH_WORKSPACE_ROUTE
        await win.loadURL(url.href)
      } else {
        await win.loadFile(resolve(app.getAppPath(), 'out', 'renderer', 'index.html'), { hash: BRANCH_WORKSPACE_ROUTE })
      }
      await authorize()
      return { opened: true }
    } catch (error) { close(); throw error }
  } finally { opening.delete(ctx.senderId) }
}
