// src/main/modules/backup/backup.rate-limit.ts

// Authenticated owner reauthentication only. Pre-login and recovery keep their independent durable limits.
const WINDOW_MS=5*60_000, MAX_FAILURES=5, MAX_ACCOUNTS=128, MAX_ACTIVE=4
interface Bucket { failures:number[]; active:boolean }
const attempts=new Map<string,Bucket>()
let active=0
export function beginBackupAttempt(key:string,now:()=>number=()=>performance.now()):(failed:boolean)=>void{
  const started=now()
  for(const [k,v] of attempts){
    v.failures=v.failures.filter(t=>started-t<WINDOW_MS)
    if(!v.active&&!v.failures.length)attempts.delete(k)
  }
  const old=attempts.get(key)
  if(old&&old.failures.length>=MAX_FAILURES)throw new Error('BACKUP_RATE_LIMITED')
  if(old?.active||active>=MAX_ACTIVE)throw new Error('BACKUP_BUSY')
  if(!old&&attempts.size>=MAX_ACCOUNTS)throw new Error('BACKUP_RATE_LIMITED')
  const bucket=old??{failures:[],active:false}
  bucket.active=true;active++;attempts.set(key,bucket)
  let finished=false
  return failed=>{
    if(finished)return
    finished=true;active--;bucket.active=false
    const ended=now()
    bucket.failures=bucket.failures.filter(t=>ended-t<WINDOW_MS)
    if(failed)bucket.failures.push(ended)
    if(!bucket.failures.length)attempts.delete(key)
  }
}
