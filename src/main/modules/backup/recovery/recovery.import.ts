// src/main/modules/backup/recovery/recovery.import.ts

import { BackupError } from '../../../../shared/contracts/backup/backup'
import { visitBackup } from '../backup.record-stream'
import { quoteIdentifier as q } from '../backup.schema'
import { openBackupDb,limitDatabaseSize } from '../backup.sqlite'
import type { BackupValue } from '../backup.codec'
import type { RecordManifest } from '../backup.manifest'
import { applyTrustedMigrations,validateMigrationPrefix,type BundledMigration } from './recovery.migrations'
import { validateImportSchema,validateImportedData } from './recovery.validation'
import { assertBackupEntitlement } from '../backup.security'
// Target must be a new file inside a private, randomly named staging directory.
export async function importLogicalBackup(input:string,key:Uint8Array,staging:string,bundle:readonly BundledMigration[],reviewed:ReadonlySet<string>,signal?:AbortSignal,maxStagingBytes?:bigint):Promise<RecordManifest>{
  const db=openBackupDb(staging,false,false);let manifest:RecordManifest|undefined
  let current='';let insert:ReturnType<typeof db.prepare<BackupValue[]>>|undefined
  try{
    if(maxStagingBytes!==undefined)limitDatabaseSize(db,maxStagingBytes)
    const m=await visitBackup(input,key,{
      manifest(value){assertBackupEntitlement(value.portableLicense,value.tenantId);validateMigrationPrefix(value.migrations,bundle);applyTrustedMigrations(db,bundle,value.migrations.length);validateImportSchema(db,value);db.pragma('foreign_keys = OFF');db.exec('BEGIN IMMEDIATE');manifest=value},
      row(table,values){if(!manifest||!db.inTransaction)throw new BackupError('INTEGRITY_FAILED');if(table!==current){const t=manifest.tables.find(v=>v.name===table);if(!t)throw new BackupError('SCHEMA_MISMATCH');insert=db.prepare<BackupValue[]>(`INSERT INTO ${q(table)} (${t.columns.map(q).join(',')}) VALUES (${t.columns.map(()=>'?').join(',')})`);current=table}insert!.run(...values)}
    },signal)
    if(!db.inTransaction)throw new BackupError('INTEGRITY_FAILED');validateImportedData(db,m,reviewed);db.exec('COMMIT');db.pragma('foreign_keys = ON');return m
  }catch(e){if(db.inTransaction)db.exec('ROLLBACK');throw e}finally{db.close()}
}
