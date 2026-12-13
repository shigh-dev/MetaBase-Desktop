// src/shared/contracts/backup/backup.ts

export const BACKUP_MAGIC = 'MBF1' as const
export const BACKUP_EXTENSION = '.mbbackup' as const
export const BACKUP_FORMAT_VERSION = 1 as const
export const BACKUP_MAX_FRAME_BYTES = 1024 * 1024
export const BACKUP_MAX_RECORD_BYTES = 1024 * 1024 - 4
export const BACKUP_MAX_COLUMNS = 1024
export const BACKUP_MAX_TABLES = 4096
export type BackupErrorCode = 'FORMAT_INVALID' | 'AUTHENTICATION_FAILED' | 'LIMIT_EXCEEDED' | 'SCHEMA_UNCLASSIFIED' | 'SCHEMA_MISMATCH' | 'POLICY_PENDING' | 'CANCELLED' | 'INTEGRITY_FAILED' | 'UNSUPPORTED_VERSION'
export class BackupError extends Error {
  constructor(readonly code: BackupErrorCode) { super(code); this.name = 'BackupError' }
}
export type BackupPhase = 'snapshot' | 'export' | 'verify' | 'publish' | 'complete'
export interface BackupProgress { readonly phase: BackupPhase; readonly records: string; readonly bytes: string }
export interface BackupResult { readonly backupId: string; readonly createdAt: string; readonly sizeBytes: string; readonly sha256: string }
