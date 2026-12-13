// src/main/modules/backup/backup.schema.ts

import { createHash } from 'node:crypto'
import { BackupError, BACKUP_MAX_COLUMNS, BACKUP_MAX_TABLES } from '../../../shared/contracts/backup/backup'
import type { BackupColumnType, BackupTable } from '../../../shared/contracts/backup/backup-manifest'
export interface SchemaReader { all(sql: string): readonly Record<string,unknown>[] }
const types = new Set<string>(['TEXT','INTEGER','BIGINT','REAL','BOOLEAN','DATETIME','JSONB','BLOB','NUMERIC','VARCHAR(36)','VARCHAR(64)','VARCHAR(255)'])
export function quoteIdentifier(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(name)) throw new BackupError('SCHEMA_UNCLASSIFIED')
  return '"'+name+'"'
}
function integer(n: unknown): number { const v = typeof n === 'bigint' ? Number(n) : n; if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0) throw new BackupError('SCHEMA_MISMATCH'); return v }
function text(n: unknown): string { if (typeof n !== 'string') throw new BackupError('SCHEMA_MISMATCH'); return n }
export function discoverBackupSchema(db: SchemaReader): BackupTable[] {
  const rows = db.all('PRAGMA main.table_list').filter(r => r.schema === 'main' && r.name !== 'sqlite_schema' && r.name !== 'sqlite_sequence')
  if (rows.length > BACKUP_MAX_TABLES) throw new BackupError('LIMIT_EXCEEDED')
  return rows.map(r => {
    if (r.type !== 'table') throw new BackupError('SCHEMA_UNCLASSIFIED')
    const name = text(r.name), q = quoteIdentifier(name)
    const columns = db.all(`PRAGMA main.table_xinfo(${q})`).map(c => {
      const type = text(c.type).toUpperCase(), column = text(c.name); quoteIdentifier(column)
      if (!types.has(type)) throw new BackupError('SCHEMA_UNCLASSIFIED')
      return {name:column,type:type as BackupColumnType,notNull:integer(c.notnull) === 1,primaryKey:integer(c.pk),hidden:integer(c.hidden)}
    })
    if (!columns.length || columns.length > BACKUP_MAX_COLUMNS || columns.some(c=>c.hidden!==0)) throw new BackupError('SCHEMA_UNCLASSIFIED')
    const foreignKeys = db.all(`PRAGMA main.foreign_key_list(${q})`).map(f=>({id:integer(f.id),seq:integer(f.seq),table:text(f.table),from:text(f.from),to:f.to===null?null:text(f.to),onUpdate:text(f.on_update),onDelete:text(f.on_delete),match:text(f.match)})).sort((a,b)=>a.id-b.id||a.seq-b.seq)
    return {name,columns,foreignKeys}
  }).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)
}
export function tableSchemaHash(table: BackupTable): string { return createHash('sha256').update(JSON.stringify(table)).digest('hex') }
export function databaseSchemaHash(tables: readonly BackupTable[]): string { return createHash('sha256').update(JSON.stringify(tables.map(t=>[t.name,tableSchemaHash(t)]))).digest('hex') }
