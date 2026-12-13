// src/main/modules/backup/backup.access.ts

import * as argon2 from 'argon2'
import { RpcFault,type RpcContext } from '../../platform/ipc/rpc-router'
import { authSessionService } from '../auth/auth.session'
import { authorizeWorkspaceContext } from '../auth/auth.authorization'
import { getDatabasePath } from '../../database/paths'
import { openBackupDb } from './backup.sqlite'
import { verifyStagedOwner } from './backup.owner'
import { beginBackupAttempt } from './backup.rate-limit'
// Owner membership is checked independently of renderer and generic feature permissions.
export function assertCurrentOwner(tenantId:string,userId:string):void{const db=openBackupDb(getDatabasePath(),true);try{const now=new Date().toISOString();const found=db.prepare(`SELECT 1 FROM User u JOIN UserMembership m ON m.userId=u.id JOIN RoleAssignment a ON a.membershipId=m.id AND a.tenantId=m.tenantId JOIN Role r ON r.id=a.roleId AND r.ownerKey=a.tenantId WHERE u.id=? AND u.status='ACTIVE' AND m.tenantId=? AND m.status='ACTIVE' AND m.archivedAt IS NULL AND (m.expiresAt IS NULL OR (CASE WHEN typeof(m.expiresAt)='integer' THEN julianday(m.expiresAt/1000.0,'unixepoch') ELSE julianday(m.expiresAt) END)>julianday(?)) AND a.status='ACTIVE' AND a.revokedAt IS NULL AND a.targetKey=('TENANT:'||m.tenantId) AND a.scope='TENANT' AND a.legalEntityId IS NULL AND a.branchId IS NULL AND (CASE WHEN typeof(a.validFrom)='integer' THEN julianday(a.validFrom/1000.0,'unixepoch') ELSE julianday(a.validFrom) END)<=julianday(?) AND (a.validUntil IS NULL OR (CASE WHEN typeof(a.validUntil)='integer' THEN julianday(a.validUntil/1000.0,'unixepoch') ELSE julianday(a.validUntil) END)>julianday(?)) AND r.code='OWNER' AND r.kind='TENANT' AND r.tenantId=m.tenantId AND r.status='ACTIVE' AND r.isSystemProtected=1 AND r.archivedAt IS NULL LIMIT 1`).get(userId,tenantId,now,now,now);if(!found)throw new RpcFault('ACCESS_DENIED')}finally{db.close()}}
export async function backupActor(ctx:RpcContext,password?:string){
  const p=ctx.principal
  if(p.kind!=='session')throw new RpcFault('AUTH_REQUIRED')
  const actor=await authSessionService.requireAuthenticated(ctx.senderId)
  if(actor.mustChangePassword||actor.userId!==p.userId||actor.tenantId!==p.tenantId||actor.deviceId!==p.deviceId||actor.sessionId!==p.sessionId)throw new RpcFault('ACCESS_DENIED')
  await authorizeWorkspaceContext(actor);assertCurrentOwner(actor.tenantId,actor.userId)
  if(password!==undefined){
    let finish:(failed:boolean)=>void
    try{finish=beginBackupAttempt(actor.tenantId+':'+actor.userId)}catch(e){throw new RpcFault(e instanceof Error&&e.message==='BACKUP_BUSY'?'BUSY':'RATE_LIMITED')}
    let failed=false
    try{
      const db=openBackupDb(getDatabasePath(),true)
      try{
        const row=db.prepare('SELECT usernameNormalized FROM User WHERE id=?').get(actor.userId) as {usernameNormalized:string}|undefined
        failed=true
        if(!row||await verifyStagedOwner(db,actor.tenantId,row.usernameNormalized,password,(h,p)=>argon2.verify(h,p))!==actor.userId)throw new RpcFault('ACCESS_DENIED')
        failed=false
      }finally{db.close()}
    }catch(e){if(failed)throw new RpcFault('ACCESS_DENIED');throw e}
    finally{finish(failed)}
  }
  const current=await authSessionService.requireAuthenticated(ctx.senderId)
  if(current.sessionId!==actor.sessionId||current.credentialVersion!==actor.credentialVersion||current.membershipId!==actor.membershipId||current.mustChangePassword)throw new RpcFault('ACCESS_DENIED')
  assertCurrentOwner(actor.tenantId,actor.userId);return actor
}
