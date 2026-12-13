// src/main/modules/backup/backup.catalog.ts

import { isAbsolute,dirname,resolve } from 'node:path'
import { lstat } from 'node:fs/promises'
import type { BackupResult } from '../../../shared/contracts/backup/backup'
import { UUID_PATTERN } from '../../../shared/contracts/license-portable'
import { readProtectedJson,writeProtectedJson } from './backup.protector'
import { hashBackupFile } from './backup.verification'
import { planRetention,removeVerifiedManagedBackup,type ManagedBackup } from './backup.retention'
export interface CatalogEntry extends ManagedBackup {result:BackupResult;tenantId:string;keyGeneration?:string}
const MAX=1000
function isEntry(v:unknown):v is CatalogEntry{if(!v||typeof v!=='object')return false;const e=v as CatalogEntry;return typeof e.path==='string'&&isAbsolute(e.path)&&e.path.endsWith('.mbbackup')&&typeof e.tenantId==='string'&&UUID_PATTERN.test(e.tenantId)&&(e.keyGeneration===undefined||typeof e.keyGeneration==='string'&&/^[0-9a-f]{64}$/.test(e.keyGeneration))&&e.verified===true&&typeof e.automatic==='boolean'&&typeof e.protected==='boolean'&&!!e.result&&UUID_PATTERN.test(e.result.backupId)&&e.createdAt===e.result.createdAt&&Number.isFinite(Date.parse(e.createdAt))&&/^[0-9a-f]{64}$/.test(e.sha256)&&e.result.sha256===e.sha256&&/^[1-9][0-9]{0,18}$/.test(e.result.sizeBytes)}
export async function loadCatalog(path:string):Promise<CatalogEntry[]>{const v=await readProtectedJson(path);if(v===null)return [];if(!Array.isArray(v)||v.length>MAX||!v.every(isEntry)||new Set(v.map(e=>resolve(e.path))).size!==v.length)throw new Error('BACKUP_CATALOG_INVALID');return v}
export async function saveCatalog(path:string,entries:CatalogEntry[]){if(entries.length>MAX||!entries.every(isEntry))throw new Error('BACKUP_CATALOG_LIMIT');await writeProtectedJson(path,entries)}
export async function pruneCatalog(path:string,entries:CatalogEntry[],latest:CatalogEntry,keep:number):Promise<CatalogEntry[]>{const root=dirname(latest.path);const group=entries.filter(e=>e.tenantId===latest.tenantId&&e.keyGeneration===latest.keyGeneration&&resolve(dirname(e.path))===resolve(root));const planned=planRetention(group,keep);if(!planned.length)return entries;const info=await lstat(latest.path,{bigint:true});if(!info.isFile()||info.isSymbolicLink()||info.size!==BigInt(latest.result.sizeBytes)||await hashBackupFile(latest.path)!==latest.sha256)return entries;for(const candidate of planned){if(candidate.path===latest.path)continue;try{await removeVerifiedManagedBackup(root,candidate);entries=entries.filter(e=>e.path!==candidate.path)}catch{/* inaccessible or modified files are never deleted */}}await saveCatalog(path,entries);return entries}
