// scripts/verify-backup-schema.ts

import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync,rmSync,readdirSync,readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash,randomUUID } from 'node:crypto'
import { discoverBackupSchema } from '../src/main/modules/backup/backup.schema'
import { inspectPolicyCoverage } from '../src/main/modules/backup/backup.policy'
import { REVIEWED_BACKUP_TABLES } from '../src/main/modules/backup/backup.reviewed-policy'
// Node 22.13+; avoids a dependency on the Electron-rebuilt native SQLite module during release builds.
const [input,...extra]=process.argv.slice(2)
if(extra.length)throw new Error('Usage: tsx scripts/verify-backup-schema.ts [disposable-db-path]')
const temp=input?null:mkdtempSync(join(tmpdir(),'metabase-schema-'));let db:DatabaseSync|undefined
try {
  db=new DatabaseSync(input??join(temp!,'schema.db'),{readOnly:!!input})
  if(!input){
    const dir=join(process.cwd(),'prisma','migrations')
    const names=readdirSync(dir,{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>d.name).sort()
    if(!names.length||names.some(n=>!/^\d{14}_[A-Za-z0-9_-]{1,200}$/.test(n)))throw new Error('BACKUP_MIGRATION_INVALID')
    db.exec('PRAGMA foreign_keys=OFF')
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec(`CREATE TABLE _prisma_migrations (id VARCHAR(36) PRIMARY KEY NOT NULL,checksum VARCHAR(64) NOT NULL,finished_at DATETIME,migration_name VARCHAR(255) NOT NULL,logs TEXT,rolled_back_at DATETIME,started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,applied_steps_count INTEGER NOT NULL DEFAULT 0)`)
      const insert=db.prepare('INSERT INTO _prisma_migrations(id,checksum,finished_at,migration_name,started_at,applied_steps_count) VALUES(?,?,?,?,?,1)')
      for(const name of names){const sql=readFileSync(join(dir,name,'migration.sql'),'utf8');if(!sql.trim())throw new Error('BACKUP_MIGRATION_INVALID');db.exec(sql);const now=new Date().toISOString();insert.run(randomUUID(),createHash('sha256').update(sql,'utf8').digest('hex'),now,name,now)}
      if(db.prepare('PRAGMA foreign_key_check').get())throw new Error('BACKUP_SCHEMA_FOREIGN_KEYS')
      db.exec('COMMIT')
    }catch(e){try{db.exec('ROLLBACK')}catch{/* disposable DB */}throw e}
  }
  db.exec('PRAGMA query_only=ON')
  const tables=discoverBackupSchema({all:sql=>db!.prepare(sql).all() as Record<string,unknown>[]})
  const policies=inspectPolicyCoverage(tables),known=new Set(tables.map(t=>t.name))
  if(REVIEWED_BACKUP_TABLES.some(t=>!known.has(t)))throw new Error('BACKUP_REVIEW_POLICY_STALE')
  const pending=tables.filter(t=>policies[t.name]!=='MIGRATION_METADATA'&&!REVIEWED_BACKUP_TABLES.includes(t.name)).map(t=>t.name)
  console.log(JSON.stringify({tables:tables.length,reviewed:REVIEWED_BACKUP_TABLES.length,pending,conditionalPolicies:true,productionRecoveryApproved:false},null,2))
  if(pending.length)throw new Error('BACKUP_REVIEW_POLICY_INCOMPLETE')
}finally{db?.close();if(temp)rmSync(temp,{recursive:true,force:true})}
