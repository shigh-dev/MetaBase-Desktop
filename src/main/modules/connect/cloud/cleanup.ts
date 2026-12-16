// src/main/modules/connect/cloud/cleanup.ts
import { isCloudSlot } from '../../../../shared/contracts/connect/connect.cloud'
import { CloudHttpError,type CloudDatabase,type CloudResult } from './client'
export async function removeSlot(db:CloudDatabase,path:string,result:CloudResult,signal:AbortSignal):Promise<void>{
 if(result.value===null||!result.etag)return
 try{await db.put(path,null,signal,result.etag)}
 catch(error){if(!(error instanceof CloudHttpError&&error.status===412))throw error}
}
export async function cleanupOwnCall(db:CloudDatabase,path:string,uid:string,id:string,signal:AbortSignal):Promise<void>{
 const result=await db.get(path,signal,true)
 if(isCloudSlot(result.value)&&result.value.from===uid&&result.value.id===id)await removeSlot(db,path,result,signal)
}
