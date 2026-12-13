// src/shared/contracts/backup/backup-settings.ts

export interface BackupSettings { readonly enabled: boolean; readonly destination: string; readonly intervalHours: number; readonly retentionCount: number; readonly runMissedOnStartup: boolean }
export const DEFAULT_BACKUP_SETTINGS: Readonly<BackupSettings> = Object.freeze({ enabled: false, destination: '', intervalHours: 24, retentionCount: 7, runMissedOnStartup: true })
export function isBackupSettings(value: unknown): value is BackupSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const v = value as Record<string, unknown>
  return Object.keys(v).length === 5 && typeof v.enabled === 'boolean' && typeof v.destination === 'string' && v.destination.length <= 4096 && !/[\u0000-\u001f]/.test(v.destination) && (!v.enabled || v.destination.length > 0) && typeof v.intervalHours === 'number' && Number.isInteger(v.intervalHours) && v.intervalHours >= 1 && v.intervalHours <= 720 && typeof v.retentionCount === 'number' && Number.isInteger(v.retentionCount) && v.retentionCount >= 1 && v.retentionCount <= 365 && typeof v.runMissedOnStartup === 'boolean'
}
