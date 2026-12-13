// src/shared/contracts/backup/backup-manifest.ts

import { BACKUP_FORMAT_VERSION } from './backup'
export type BackupColumnType = 'TEXT' | 'INTEGER' | 'BIGINT' | 'REAL' | 'BOOLEAN' | 'DATETIME' | 'JSONB' | 'BLOB' | 'NUMERIC' | 'VARCHAR(36)' | 'VARCHAR(64)' | 'VARCHAR(255)'
export interface BackupColumn { readonly name: string; readonly type: BackupColumnType; readonly notNull: boolean; readonly primaryKey: number; readonly hidden: number }
export interface BackupForeignKey { readonly id: number; readonly seq: number; readonly table: string; readonly from: string; readonly to: string | null; readonly onUpdate: string; readonly onDelete: string; readonly match: string }
export interface BackupTable { readonly name: string; readonly columns: readonly BackupColumn[]; readonly foreignKeys: readonly BackupForeignKey[] }
export interface BackupMigration { readonly name: string; readonly checksum: string }
export interface BackupTableManifest { readonly name: string; readonly columns: readonly string[]; readonly schemaHash: string }
export interface BackupManifestV1 { readonly version: typeof BACKUP_FORMAT_VERSION; readonly backupId: string; readonly tenantId: string; readonly createdAt: string; readonly schemaHash: string; readonly migrations: readonly BackupMigration[]; readonly tables: readonly BackupTableManifest[]; readonly portableLicense: string; readonly mediaIncluded: false }
