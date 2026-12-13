// src/main/modules/backup/recovery/recovery.gate.ts
// Process-local guard. The authenticated disk journal remains authoritative at startup.
// Once queued, do not accept new business operations before restart.
let pending=false
export function markRecoveryPending():void{pending=true}
export function isRecoveryPending():boolean{return pending}
