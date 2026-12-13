// src/main/modules/backup/backup.sqlite.ts

import Database from 'better-sqlite3'
import type { BackupValue } from './backup.codec'
import { discoverBackupSchema } from './backup.schema'
import { BackupError } from '../../../shared/contracts/backup/backup'
export type BackupDb = Database.Database
export function openBackupDb(path: string, readonly: boolean, fileMustExist = true): BackupDb {
  const db = new Database(path, { readonly, fileMustExist, timeout: 10000 })
  try {
    db.pragma('trusted_schema = OFF')
    db.pragma('foreign_keys = ON')
    db.pragma('busy_timeout = 10000')
    if (readonly) db.pragma('query_only = ON')
    return db
  } catch (error) { db.close(); throw error }
}
export function readSchema(db: BackupDb) {
  return discoverBackupSchema({ all: sql => db.prepare(sql).all() as Record<string, unknown>[] })
}
export function rows(db: BackupDb, sql: string): Iterable<readonly BackupValue[]> {
  return db.prepare(sql).safeIntegers(true).raw(true).iterate() as Iterable<readonly BackupValue[]>
}
export function assertDatabaseIntegrity(db: BackupDb): void {
  if (db.pragma('quick_check(1)', { simple: true }) !== 'ok' || db.prepare('PRAGMA foreign_key_check').get() !== undefined) throw new BackupError('INTEGRITY_FAILED')
}
export function countRows(db: BackupDb, quotedTable: string): bigint {
  const row = db.prepare(`SELECT count(*) AS n FROM ${quotedTable}`).safeIntegers(true).get() as {n: bigint}
  if (typeof row.n !== 'bigint' || row.n < 0n) throw new BackupError('INTEGRITY_FAILED')
  return row.n
}

// Keep temporary recovery from consuming the entire volume. SQLite page limit is per connection.
export function limitDatabaseSize(db:BackupDb,bytes:bigint):void {
  const size=db.pragma('page_size',{simple:true})
  if(typeof size!=='number'||!Number.isSafeInteger(size)||size<512||bytes<=0n)throw new BackupError('LIMIT_EXCEEDED')
  const pages=bytes/BigInt(size),limit=pages>2147483646n?2147483646n:pages
  if(limit<1n)throw new BackupError('LIMIT_EXCEEDED')
  const applied=db.pragma(`max_page_count = ${limit}`,{simple:true})
  if(typeof applied!=='number'||BigInt(applied)>limit)throw new BackupError('LIMIT_EXCEEDED')
}
