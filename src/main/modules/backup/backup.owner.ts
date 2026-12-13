// src/main/modules/backup/backup.owner.ts

import { BackupError } from '../../../shared/contracts/backup/backup'
import type { BackupDb } from './backup.sqlite'
// Caller must apply a persistent per-installation recovery rate limiter before invoking this function.
// Hash validation bounds resource usage for a crafted archive, before invoking Argon2.
export function boundedArgon2Hash(hash:unknown):hash is string{
  if(typeof hash!=='string'||hash.length>1024)return false
  const m=/^\$argon2id\$v=19\$m=([1-9]\d{0,7}),t=([1-9]\d{0,2}),p=([1-9]\d{0,2})\$[A-Za-z0-9+/]{8,128}\$[A-Za-z0-9+/]{16,128}$/.exec(hash)
  return !!m&&Number(m[1])>=8192&&Number(m[1])<=262144&&Number(m[2])<=10&&Number(m[3])<=8&&Number(m[1])>=8*Number(m[3])
}
export async function verifyStagedOwner(db:BackupDb,tenantId:string,usernameNormalized:string,password:string,verify:(hash:string,password:string)=>Promise<boolean>,now=new Date()):Promise<string>{
  if(!usernameNormalized||usernameNormalized.length>256||!password||password.length>1024)throw new BackupError('AUTHENTICATION_FAILED')
  const found=db.prepare(`SELECT DISTINCT u.id,c.passwordHash,c.passwordExpiresAt,c.mustChangePassword,c.lockedUntil AS credentialLock,u.lockedUntil AS userLock FROM User u JOIN UserCredential c ON c.userId=u.id JOIN UserMembership m ON m.userId=u.id JOIN RoleAssignment a ON a.membershipId=m.id AND a.tenantId=m.tenantId JOIN Role r ON r.id=a.roleId AND r.ownerKey=a.tenantId WHERE m.tenantId=? AND u.usernameNormalized=? AND u.status='ACTIVE' AND c.status='ACTIVE' AND c.revokedAt IS NULL AND c.hashAlgorithm='ARGON2ID' AND m.status='ACTIVE' AND m.archivedAt IS NULL AND (m.expiresAt IS NULL OR (CASE WHEN typeof(m.expiresAt)='integer' THEN julianday(m.expiresAt/1000.0,'unixepoch') ELSE julianday(m.expiresAt) END)>julianday(?)) AND a.status='ACTIVE' AND a.revokedAt IS NULL AND a.targetKey=('TENANT:' || m.tenantId) AND a.scope='TENANT' AND a.legalEntityId IS NULL AND a.branchId IS NULL AND (CASE WHEN typeof(a.validFrom)='integer' THEN julianday(a.validFrom/1000.0,'unixepoch') ELSE julianday(a.validFrom) END)<=julianday(?) AND (a.validUntil IS NULL OR (CASE WHEN typeof(a.validUntil)='integer' THEN julianday(a.validUntil/1000.0,'unixepoch') ELSE julianday(a.validUntil) END)>julianday(?)) AND r.code='OWNER' AND r.tenantId=? AND r.kind='TENANT' AND r.status='ACTIVE' AND r.archivedAt IS NULL AND r.isSystemProtected=1 LIMIT 2`).all(tenantId,usernameNormalized,now.toISOString(),now.toISOString(),now.toISOString(),tenantId) as Array<{id:string;passwordHash:unknown;passwordExpiresAt:unknown;mustChangePassword:number;credentialLock:unknown;userLock:unknown}>
  const row=found[0];if(found.length!==1||!boundedArgon2Hash(row.passwordHash))throw new BackupError('AUTHENTICATION_FAILED')
  function time(v:unknown):number|null {if(v===null)return null;const n=typeof v==='number'?v:typeof v==='string'?Date.parse(v):NaN;if(!Number.isFinite(n))throw new BackupError('AUTHENTICATION_FAILED');return n}
  const exp=time(row.passwordExpiresAt),cl=time(row.credentialLock),ul=time(row.userLock),n=now.getTime()
  if((exp!==null&&exp<=n)||(cl!==null&&cl>n)||(ul!==null&&ul>n)||row.mustChangePassword!==0||!(await verify(row.passwordHash,password)))throw new BackupError('AUTHENTICATION_FAILED')
  return row.id
}
