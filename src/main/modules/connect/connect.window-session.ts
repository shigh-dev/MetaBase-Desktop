// src/main/modules/connect/connect.window-session.ts
import type { BrowserWindow, WebContents } from 'electron'
import type { AuthenticatedContext } from '../auth/auth.session'
import type { ConnectSession } from './connect.session'

export interface BranchWindowSession {
  readonly window: BrowserWindow
  readonly parent: BrowserWindow
  readonly binding: ConnectSession
  readonly actor: AuthenticatedContext
  readonly peerId: string
  readonly relationship: { readonly pairedAt: number; readonly requestId: string }
  readonly authorize: () => Promise<void>
}
const windows = new Map<number, BranchWindowSession>()
export function addBranchWindow(entry: BranchWindowSession): () => void {
  const sender = entry.window.webContents
  if (windows.has(sender.id)) throw new Error('CONNECT_WINDOW_EXISTS')
  const id = sender.id
  windows.set(id, entry)
  return () => { if (windows.get(id) === entry) windows.delete(id) }
}
export function branchWindowFor(sender: WebContents): BranchWindowSession | undefined {
  if (sender.isDestroyed()) return undefined
  const entry = windows.get(sender.id)
  return entry && !entry.window.isDestroyed() && entry.window.webContents === sender ? entry : undefined
}
export function findBranchWindow(parentId: number, peerId: string): BranchWindowSession | undefined {
  return [...windows.values()].find(v => v.binding.senderId === parentId && v.peerId === peerId && !v.window.isDestroyed())
}
export function closeBranchWindowsForPeer(parentId: number, peerId: string): void {
  for (const entry of windows.values()) if (entry.binding.senderId === parentId && entry.peerId === peerId && !entry.window.isDestroyed()) entry.window.destroy()
}
