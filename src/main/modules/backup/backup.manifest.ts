// src/main/modules/backup/backup.manifest.ts
import { isPortableAuthorizationToken } from '../license/license.portable.service'

import { randomUUID } from 'node:crypto'
import { BackupError, BACKUP_FORMAT_VERSION, BACKUP_MAX_FRAME_BYTES } from '../../../shared/contracts/backup/backup'
import type { BackupManifestV1, BackupMigration, PortableRecoveryV1 } from '../../../shared/contracts/backup/backup-manifest'
import { UUID_PATTERN } from '../../../shared/contracts/license-portable'
import { databaseSchemaHash, tableSchemaHash, quoteIdentifier as q } from './backup.schema'
import { countRows, readSchema, type BackupDb } from './backup.sqlite'
import { assertBackupEntitlement, assertSingleTenant } from './backup.security'
export interface RecordManifest extends BackupManifestV1 { readonly counts: readonly string[] }
const hex=/^[a-f0-9]{64}$/
export function isPortableRecovery(value: unknown): value is PortableRecoveryV1 {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const v = value as Record<string,unknown>
  return Object.keys(v).length === 6 && v.version === 1 &&
    [v.userId,v.deviceId,v.factorId].every(id => typeof id === 'string' && UUID_PATTERN.test(id)) &&
    typeof v.secret === 'string' && /^[A-Z2-7]{32}$/.test(v.secret) &&
    typeof v.lastStep === 'number' && Number.isSafeInteger(v.lastStep) && v.lastStep >= 0 &&
    v.lastStep <= Math.floor(Number.MAX_SAFE_INTEGER / 30_000)
}
export function readMigrations(db:BackupDb): BackupMigration[] {
  const rows=db.prepare('SELECT migration_name AS name,checksum,finished_at,rolled_back_at,applied_steps_count FROM _prisma_migrations ORDER BY migration_name').all() as Array<BackupMigration & {finished_at:unknown;rolled_back_at:unknown;applied_steps_count:number}>
  if(!rows.length||rows.length>4096||new Set(rows.map(x=>x.name)).size!==rows.length||rows.some(x=>!/^\d{14}_[A-Za-z0-9_-]{1,200}$/.test(x.name)||!hex.test(x.checksum)||!x.finished_at||x.rolled_back_at!==null||x.applied_steps_count!==1)) throw new BackupError('SCHEMA_MISMATCH')
  return rows.map(({name,checksum})=>({name,checksum}))
}
export function makeManifest(db:BackupDb,tenantId:string,portableLicense:string,portableRecovery?:PortableRecoveryV1):RecordManifest {
  assertSingleTenant(db.prepare('SELECT id FROM Tenant LIMIT 2').all() as Record<string,unknown>[],tenantId)
  assertBackupEntitlement(portableLicense,tenantId)
  const schema=readSchema(db), tables=schema.filter(t=>t.name!=='_prisma_migrations')
  return {version:BACKUP_FORMAT_VERSION,backupId:randomUUID(),tenantId,createdAt:new Date().toISOString(),schemaHash:databaseSchemaHash(schema),migrations:readMigrations(db),tables:tables.map(t=>({name:t.name,columns:t.columns.map(c=>c.name),schemaHash:tableSchemaHash(t)})),portableLicense,mediaIncluded:false,...(portableRecovery ? {portableRecovery} : {}),counts:tables.map(t=>countRows(db,q(t.name)).toString())}
}
export function encodeManifest(m:RecordManifest):Buffer {
  const b=Buffer.from(JSON.stringify(m),'utf8'); if(b.length>BACKUP_MAX_FRAME_BYTES)throw new BackupError('LIMIT_EXCEEDED');return b
}
export function decodeManifest(b:Buffer):RecordManifest {
  if(!b.length||b.length>BACKUP_MAX_FRAME_BYTES)throw new BackupError('FORMAT_INVALID')
  const v=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b)) as RecordManifest
  if(!v||typeof v!=='object'||Object.keys(v).length!==(v.portableRecovery===undefined?10:11)||v.version!==1||typeof v.backupId!=='string'||!UUID_PATTERN.test(v.backupId)||typeof v.tenantId!=='string'||!UUID_PATTERN.test(v.tenantId)||typeof v.createdAt!=='string'||!Number.isFinite(Date.parse(v.createdAt))||new Date(v.createdAt).toISOString()!==v.createdAt||typeof v.schemaHash!=='string'||!hex.test(v.schemaHash)||v.mediaIncluded!==false||typeof v.portableLicense!=='string'||v.portableLicense.length>8192||!Array.isArray(v.tables)||v.tables.length>4096||!Array.isArray(v.counts)||v.counts.length!==v.tables.length||v.counts.some(x=>typeof x!=='string'||! /^(0|[1-9][0-9]{0,18})$/.test(x))||!Array.isArray(v.migrations)||!v.migrations.length||v.migrations.length>4096)throw new BackupError('FORMAT_INVALID')
  if(v.portableRecovery!==undefined && (!isPortableAuthorizationToken(v.portableLicense) || !isPortableRecovery(v.portableRecovery)))throw new BackupError('FORMAT_INVALID')
  if(Object.keys(v).some(k=>!['version','backupId','tenantId','createdAt','schemaHash','migrations','tables','portableLicense','portableRecovery','mediaIncluded','counts'].includes(k)))throw new BackupError('FORMAT_INVALID')
  for(const t of v.tables){if(!t||Object.keys(t).length!==3||typeof t.name!=='string'||t.name==='_prisma_migrations'||!Array.isArray(t.columns)||!t.columns.length||t.columns.length>1024||new Set(t.columns).size!==t.columns.length||typeof t.schemaHash!=='string'||!hex.test(t.schemaHash))throw new BackupError('FORMAT_INVALID');q(t.name);for(const c of t.columns){if(typeof c!=='string')throw new BackupError('FORMAT_INVALID');q(c)}}
  if(new Set(v.tables.map(t=>t.name)).size!==v.tables.length)throw new BackupError('FORMAT_INVALID')
  for(const m of v.migrations)if(!m||Object.keys(m).length!==2||typeof m.name!=='string'||!/^\d{14}_[A-Za-z0-9_-]{1,200}$/.test(m.name)||typeof m.checksum!=='string'||!hex.test(m.checksum))throw new BackupError('FORMAT_INVALID')
  if(new Set(v.migrations.map(m=>m.name)).size!==v.migrations.length)throw new BackupError('FORMAT_INVALID')
  return v
}
