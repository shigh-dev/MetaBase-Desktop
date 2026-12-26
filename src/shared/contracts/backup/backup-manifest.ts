// src/shared/contracts/backup/backup-manifest.ts

import { BACKUP_FORMAT_VERSION } from './backup'
export type BackupColumnType = 'TEXT' | 'INTEGER' | 'BIGINT' | 'REAL' | 'BOOLEAN' | 'DATETIME' | 'JSONB' | 'BLOB' | 'NUMERIC' | 'VARCHAR(36)' | 'VARCHAR(64)' | 'VARCHAR(255)'
export interface BackupColumn { readonly name: string; readonly type: BackupColumnType; readonly notNull: boolean; readonly primaryKey: number; readonly hidden: number }
export interface BackupForeignKey { readonly id: number; readonly seq: number; readonly table: string; readonly from: string; readonly to: string | null; readonly onUpdate: string; readonly onDelete: string; readonly match: string }
export interface BackupTable { readonly name: string; readonly columns: readonly BackupColumn[]; readonly foreignKeys: readonly BackupForeignKey[] }
export interface BackupMigration { readonly name: string; readonly checksum: string }
export interface BackupTableManifest { readonly name: string; readonly columns: readonly string[]; readonly schemaHash: string }
/** Internal backup metadata. Never expose this record over renderer RPC.
 * The TOTP secret is protected by the archive key, not an independent factor
 * against someone who can already decrypt the archive. */
export interface PortableRecoveryV1 {
  readonly version: 1
  readonly userId: string
  readonly deviceId: string
  readonly factorId: string
  readonly secret: string
  readonly lastStep: number
}
export interface BackupManifestV1 { readonly portableRecovery?: PortableRecoveryV1; readonly version: typeof BACKUP_FORMAT_VERSION; readonly backupId: string; readonly tenantId: string; readonly createdAt: string; readonly schemaHash: string; readonly migrations: readonly BackupMigration[]; readonly tables: readonly BackupTableManifest[]; readonly portableLicense: string; readonly mediaIncluded: false }
