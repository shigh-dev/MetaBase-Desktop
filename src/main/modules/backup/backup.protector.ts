// src/main/modules/backup/backup.protector.ts

import { safeStorage } from 'electron'
import { lstat, readFile, open, rename, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
const MAX=2*1024*1024
async function requireProtection(){if(process.platform!=='win32'||!(await safeStorage.isAsyncEncryptionAvailable()))throw new Error('BACKUP_PROTECTION_UNAVAILABLE')}
export async function readProtectedJson(path:string):Promise<unknown|null>{let s;try{s=await lstat(path)}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e}if(!s.isFile()||s.isSymbolicLink()||s.size<1||s.size>MAX)throw new Error('BACKUP_VAULT_INVALID');await requireProtection();const plain=await safeStorage.decryptStringAsync(await readFile(path));if(plain.result.length>MAX)throw new Error('BACKUP_VAULT_INVALID');return JSON.parse(plain.result)}
export async function writeProtectedJson(path:string,value:unknown):Promise<void>{await requireProtection();const text=JSON.stringify(value);if(text.length>MAX/2)throw new Error('BACKUP_VAULT_LIMIT');const data=await safeStorage.encryptStringAsync(text);if(!data.length||data.length>MAX)throw new Error('BACKUP_VAULT_LIMIT');const temp=path+'.'+randomUUID()+'.partial';const f=await open(temp,'wx',0o600);try{try{await f.writeFile(data);await f.sync()}finally{await f.close()}const old=await lstat(path).catch(e=>{if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e});if(old&&(!old.isFile()||old.isSymbolicLink()))throw new Error('BACKUP_VAULT_INVALID');await rename(temp,path)}finally{await unlink(temp).catch(()=>undefined)}}
