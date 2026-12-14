// src/main/modules/backup/recovery/recovery.gate.ts
// Process-local guard. The authenticated disk journal remains authoritative at startup.
// Once queued, do not accept new business operations before restart.
let pending=false
const listeners=new Set<()=>void>()
export function onRecoveryPending(listener:()=>void):()=>void{listeners.add(listener);if(pending)listener();return ()=>{listeners.delete(listener)}}
export function markRecoveryPending():void{if(pending)return;pending=true;for(const listener of listeners){try{listener()}catch{console.warn('[MetaBase] Recovery listener failed')}}}
export function isRecoveryPending():boolean{return pending}
