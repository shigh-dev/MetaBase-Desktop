// src/main/modules/backup/backup.rate-limit.ts

// Process-local throttle for authenticated RPC reauthentication. Persistent pre-login recovery uses a separate guard in the final integration.
const attempts=new Map<string,{since:number;count:number}>()
export function consumeBackupAttempt(key:string,now=Date.now()):void{for(const [k,v] of attempts)if(now-v.since>=300000)attempts.delete(k);if(attempts.size>=128&&!attempts.has(key))throw new Error('BACKUP_RATE_LIMITED');const v=attempts.get(key)??{since:now,count:0};if(v.count>=5)throw new Error('BACKUP_RATE_LIMITED');v.count++;attempts.set(key,v)}
