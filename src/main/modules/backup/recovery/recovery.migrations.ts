// src/main/modules/backup/recovery/recovery.migrations.ts

import { createHash, randomUUID } from 'node:crypto'
import type { BackupMigration } from '../../../../shared/contracts/backup/backup-manifest'
import { BackupError } from '../../../../shared/contracts/backup/backup'
import { readMigrations } from '../backup.manifest'
import { assertDatabaseIntegrity, type BackupDb } from '../backup.sqlite'
export interface BundledMigration extends BackupMigration { readonly sql:string }
export function validateMigrationPrefix(recorded:readonly BackupMigration[],bundle:readonly BundledMigration[]):void{
  if(!recorded.length||recorded.length>bundle.length||new Set(bundle.map(x=>x.name)).size!==bundle.length)throw new BackupError('UNSUPPORTED_VERSION')
  for(let i=0;i<bundle.length;i++){const b=bundle[i];if(!/^\d{14}_[A-Za-z0-9_-]{1,200}$/.test(b.name)||!b.sql.trim()||createHash('sha256').update(b.sql,'utf8').digest('hex')!==b.checksum||(i>0&&bundle[i-1].name>=b.name))throw new BackupError('SCHEMA_MISMATCH')}
  for(let i=0;i<recorded.length;i++)if(recorded[i].name!==bundle[i].name||recorded[i].checksum!==bundle[i].checksum)throw new BackupError('UNSUPPORTED_VERSION')
}
// The bundle MUST originate in the installed application, never from MBF1 or IPC.
export function applyTrustedMigrations(db:BackupDb,bundle:readonly BundledMigration[],targetCount=bundle.length):void{
  if(!Number.isInteger(targetCount)||targetCount<1||targetCount>bundle.length)throw new BackupError('SCHEMA_MISMATCH')
  validateMigrationPrefix(bundle.slice(0,targetCount),bundle)
  if(db.inTransaction)throw new BackupError('INTEGRITY_FAILED')
  db.pragma('foreign_keys = OFF')
  try{db.exec('BEGIN IMMEDIATE');db.exec(`CREATE TABLE IF NOT EXISTS _prisma_migrations (id VARCHAR(36) PRIMARY KEY NOT NULL,checksum VARCHAR(64) NOT NULL,finished_at DATETIME,migration_name VARCHAR(255) NOT NULL,logs TEXT,rolled_back_at DATETIME,started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,applied_steps_count INTEGER NOT NULL DEFAULT 0)`)
    const n=(db.prepare('SELECT count(*) AS n FROM _prisma_migrations').get() as {n:number}).n
    if(n>targetCount)throw new BackupError('UNSUPPORTED_VERSION')
    if(n)validateMigrationPrefix(readMigrations(db),bundle)
    const insert=db.prepare('INSERT INTO _prisma_migrations(id,checksum,finished_at,migration_name,started_at,applied_steps_count) VALUES(?,?,?,?,?,1)')
    for(const migration of bundle.slice(n,targetCount)){db.exec(migration.sql);if(!db.inTransaction)throw new BackupError('INTEGRITY_FAILED');const now=new Date().toISOString();insert.run(randomUUID(),migration.checksum,now,migration.name,now)}
    assertDatabaseIntegrity(db);db.exec('COMMIT')
  }catch(e){if(db.inTransaction)db.exec('ROLLBACK');throw e}finally{db.pragma('foreign_keys = ON')}
}
