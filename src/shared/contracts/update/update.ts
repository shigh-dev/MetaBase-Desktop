// src/shared/contracts/update/update.ts
export const methods = {
  status: 'update.status',
  check: 'update.check',
  download: 'update.download',
  cancel: 'update.cancel',
  install: 'update.install',
} as const
export const policy = 'update.owner'
export const errors = [
  'UPDATE_OFFLINE',
  'UPDATE_TIMEOUT',
  'UPDATE_REMOTE',
  'UPDATE_INTERNAL',
  'UPDATE_INVALID',
  'UPDATE_MISSING',
  'UPDATE_UNAVAILABLE',
  'UPDATE_STORAGE',
  'UPDATE_BUSY',
  'UPDATE_INSTALL',
  'UPDATE_CONFIG',
] as const
export type UpdateError = (typeof errors)[number]
export interface UpdateState {
  phase:
    | 'idle'
    | 'checking'
    | 'available'
    | 'current'
    | 'downloading'
    | 'verifying'
    | 'ready'
    | 'installing'
    | 'error'
  current: string
  latest?: string
  notes?: string
  size?: number
  percent?: number
  speed?: number
  transferred?: number
  detail?: string
  error?: UpdateError
}
export const empty = (v: unknown): v is null => v === null
