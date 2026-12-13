// src/main/modules/backup/backup.scheduler.ts

import { isBackupSettings, type BackupSettings } from '../../../shared/contracts/backup/backup-settings'
export interface ScheduleState { readonly lastSuccessMs:number; readonly lastAttemptMs:number }
export class BackupScheduler {
  private timer:ReturnType<typeof setTimeout>|undefined;private running=false;private stopped=true;private launchedMs=0
  constructor(private readonly settings:()=>BackupSettings,private readonly state:()=>ScheduleState,private readonly execute:()=>Promise<void>,private readonly persist:(s:ScheduleState)=>Promise<void>,private readonly onError:(error:unknown)=>void=()=>{},private readonly now:()=>number=Date.now){}
  start():void{if(!this.stopped)return;this.stopped=false;this.launchedMs=this.now();this.arm(1000)}
  stop():void{this.stopped=true;if(this.timer!==undefined)clearTimeout(this.timer);this.timer=undefined}
  private arm(ms:number):void{if(this.stopped)return;this.timer=setTimeout(()=>{void this.tick()},ms);this.timer.unref?.()}
  private async tick():Promise<void>{
    if(this.stopped||this.running)return;this.running=true
    try{const cfg=this.settings(),state=this.state(),now=this.now()
      if(!isBackupSettings(cfg)||!cfg.enabled)return
      if(!Number.isSafeInteger(now)||!Number.isSafeInteger(state.lastSuccessMs)||!Number.isSafeInteger(state.lastAttemptMs)||state.lastSuccessMs<0||state.lastAttemptMs<0||state.lastSuccessMs>now||state.lastAttemptMs>now)throw new Error('BACKUP_CLOCK_INVALID')
      const base=cfg.runMissedOnStartup?state.lastSuccessMs:Math.max(state.lastSuccessMs,this.launchedMs)
      if((state.lastSuccessMs!==0&&now-base<cfg.intervalHours*3600000)||(state.lastAttemptMs!==0&&now-state.lastAttemptMs<300000))return
      await this.persist({...state,lastAttemptMs:now});await this.execute();await this.persist({lastAttemptMs:now,lastSuccessMs:this.now()})
    }catch(e){try{this.onError(e)}catch{/* no unhandled rejection */}}finally{this.running=false;this.arm(30000)}
  }
}
