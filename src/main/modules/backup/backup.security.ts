// src/main/modules/backup/backup.security.ts

import { BackupError } from '../../../shared/contracts/backup/backup'
import { UUID_PATTERN } from '../../../shared/contracts/license-portable'
import { verifyBackupLicense } from './backup.license'
export function checkCancelled(signal?:AbortSignal):void{if(signal?.aborted)throw new BackupError('CANCELLED')}
// Only a precondition; caller must separately enforce authenticated OWNER and scope.
export function assertSingleTenant(rows:readonly Record<string,unknown>[],tenantId:string):void{
  if(!UUID_PATTERN.test(tenantId)||rows.length!==1||rows[0].id!==tenantId)throw new BackupError('INTEGRITY_FAILED')
}
export function assertBackupEntitlement(token:string,tenantId:string):void{verifyBackupLicense(token,tenantId)}
