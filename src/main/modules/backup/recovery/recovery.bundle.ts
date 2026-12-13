// src/main/modules/backup/recovery/recovery.bundle.ts

import { createHash } from 'node:crypto'
import { validateMigrationPrefix,type BundledMigration } from './recovery.migrations'
const files=import.meta.glob<string>('../../../../../prisma/migrations/*/migration.sql',{eager:true,query:'?raw',import:'default'})
export function trustedBackupMigrations():readonly BundledMigration[]{const result=Object.entries(files).map(([path,sql])=>{const name=path.replace(/\\/g,'/').split('/').at(-2);if(!name)throw new Error('BACKUP_MIGRATION_INVALID');return {name,sql,checksum:createHash('sha256').update(sql,'utf8').digest('hex')}}).sort((a,b)=>a.name.localeCompare(b.name));validateMigrationPrefix(result,result);return Object.freeze(result)}
