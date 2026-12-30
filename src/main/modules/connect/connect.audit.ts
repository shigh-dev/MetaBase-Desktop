// src/main/modules/connect/connect.audit.ts
// Operational security events, not the financial audit chain. Never log invitations, keys, passwords or addresses.
import { isCloudError,isConnectOperationError } from '../../../shared/contracts/connect/connect.cloud'
export type ConnectAuditAction='started'|'stopped'|'approved'|'confirmed'|'revoked'|'failed'|'requested'|'rejected'|'cancelled'|'revocation-delivered'|'revocation-pending'
export function connectAudit(action:ConnectAuditAction):void { console.info('[MetaBase Connect]',action) }
export function connectFailure(stage:string,error:unknown):void{
 const value=error instanceof Error?error.message:''
 const code=isCloudError(value)||isConnectOperationError(value)||['ACCESS_DENIED','AUTH_REQUIRED','BUSY','CONFLICT','CONNECT_ACCESS_DENIED','CONNECT_INVITE_EXPIRED','CONNECT_ALREADY_PAIRED','CONNECT_ID_INVALID','CONNECT_SYNC_INVALID','CONNECT_SNAPSHOT_INVALID','CONNECT_CLOUD_TIMEOUT'].includes(value)?value:'CONNECT_OPERATION_FAILED'
 console.warn('[MetaBase Connect]',{stage,code})
}
