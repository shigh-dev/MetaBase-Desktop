// src/shared/contracts/connect/connect.workspace.ts
import { connectRecord, exactKeys, isConnectLabel } from './connect.protocol'
import { isConnectDeviceId } from './connect.device-id'
import { isConnectDataset, type ConnectDataset } from './connect.datasets'
import { isPageIndex, isSnapshot } from './connect.read'
import { isConnectCacheInfo } from './connect.views'
import type { ConnectCacheInfo } from './connect.sync'

export const BRANCH_WORKSPACE_ROUTE = '/branch-workspace' as const
export const BRANCH_WORKSPACE_METHODS = Object.freeze({
  CONTEXT: 'branch-workspace.context',
  PAGE: 'branch-workspace.page',
  BUSINESS: 'branch-workspace.business',
  SUMMARY: 'branch-workspace.summary',
  EXPORT: 'branch-workspace.export',
  CLOSE: 'branch-workspace.close'
} as const)

export interface BranchWorkspaceView {
  label: string
  deviceId: string
  info: ConnectCacheInfo | null
  revision: string | null
}
export interface BranchWorkspacePageRequest {
  dataset: ConnectDataset
  index: number
  capturedAt: number
  receivedAt: number
  revision: string
}
const time = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0
export function isBranchWorkspaceView(v: unknown): v is BranchWorkspaceView {
  return connectRecord(v) && exactKeys(v, ['label', 'deviceId', 'info', 'revision']) && isConnectLabel(v.label) &&
    isConnectDeviceId(v.deviceId) && (v.info === null ? v.revision === null : isConnectCacheInfo(v.info) && isSnapshot(v.revision))
}
export function isBranchWorkspacePageRequest(v: unknown): v is BranchWorkspacePageRequest {
  return connectRecord(v) && exactKeys(v, ['dataset', 'index', 'capturedAt', 'receivedAt', 'revision']) &&
    isConnectDataset(v.dataset) && isPageIndex(v.index) && time(v.capturedAt) && time(v.receivedAt) && isSnapshot(v.revision)
}
