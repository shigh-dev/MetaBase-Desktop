// src/main/modules/backup/backup.local-paths.ts

import { lstat, mkdir, realpath, stat, statfs } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { getDatabasePath, getSecurityDirectory } from '../../database/paths'
export function backupPaths(){const root=join(getSecurityDirectory(),'backup-v1');return {root,privateRoot:join(root,'work'),configuration:join(root,'configuration.dat'),preferences:join(root,'preferences.dat'),catalog:join(root,'catalog.dat'),schedule:join(root,'schedule.json'),source:getDatabasePath()}}
export async function safeDirectory(path:string):Promise<string>{if(!isAbsolute(path))throw new Error('BACKUP_PATH_INVALID');let p=resolve(path);for(;;){const s=await lstat(p);if(!s.isDirectory()||s.isSymbolicLink())throw new Error('BACKUP_PATH_INVALID');const parent=dirname(p);if(parent===p)break;p=parent}return realpath(path)}
function within(root:string,path:string){const norm=(v:string)=>process.platform==='win32'?v.toLowerCase():v;const r=relative(norm(root),norm(path));return r===''||(!r.startsWith('..'+sep)&&r!=='..'&&!isAbsolute(r))}
export async function ensureBackupPaths(){const p=backupPaths();await safeDirectory(getSecurityDirectory());for(const dir of [p.root,p.privateRoot]){await mkdir(dir,{mode:0o700}).catch(e=>{if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e});await safeDirectory(dir)}return p}
export async function validateBackupDestination(destination:string):Promise<string>{const actual=await safeDirectory(destination);const security=await safeDirectory(getSecurityDirectory());const db=await safeDirectory(dirname(getDatabasePath()));if(within(security,actual)||actual===db||within(actual,security))throw new Error('BACKUP_PATH_INVALID');return actual}

export async function checkBackupSpace(source:string,privateRoot:string,destination:string):Promise<void>{const db=await stat(source,{bigint:true});if(!db.isFile())throw new Error('BACKUP_SOURCE_INVALID');const reserve=64n*1024n*1024n;const [work,target]=await Promise.all([stat(privateRoot,{bigint:true}),stat(destination,{bigint:true})]);const factor=work.dev===target.dev?4n:2n;for(const [path,need] of [[privateRoot,db.size*factor+reserve],[destination,db.size*factor+reserve]] as const){const fs=await statfs(path,{bigint:true});if(fs.bavail*fs.bsize<need)throw new Error('BACKUP_SPACE_INSUFFICIENT')}}
