// src/main/modules/backup/backup.jobs.ts

import { randomUUID } from 'node:crypto'
import { BackupError, type BackupProgress } from '../../../shared/contracts/backup/backup'
export class BackupJobs {
  private active: {id:string;controller:AbortController;done:Promise<unknown>}|undefined
  get busy():boolean{return !!this.active}
  start<T>(execute:(signal:AbortSignal,report:(v:BackupProgress)=>void)=>Promise<T>,report:(id:string,v:BackupProgress)=>void=()=>{}):{id:string;done:Promise<T>}{
    if(this.active)throw new BackupError('POLICY_PENDING')
    const id=randomUUID(),controller=new AbortController()
    const done=Promise.resolve().then(()=>execute(controller.signal,v=>{if(this.active?.id===id){try{report(id,v)}catch{/* observer cannot fail job */}}})).finally(()=>{if(this.active?.id===id)this.active=undefined})
    this.active={id,controller,done};return {id,done}
  }
  cancel(id:string):boolean{if(this.active?.id!==id)return false;this.active.controller.abort();return true}
  async stop():Promise<void>{const job=this.active;if(job){job.controller.abort();await job.done.catch(()=>undefined)}}
}
