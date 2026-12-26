// src/main/modules/license/license.portable.service.ts
import { createHash,createPublicKey,verify } from 'node:crypto'
import { assertLicenseNotRevoked,verifyLicenseSignature } from './license.crypto'
import { verifyPortableLicenseSignature } from './license.portable.crypto'
import { LICENSE_FULL_SUITE_FEATURE } from '../../../shared/contracts/license'
import type { PortableLicenseClaims } from '../../../shared/contracts/license-portable'

/** MetaBase owner-authorized offline recovery policy.
 * MBR1 is an internal recovery authorization, NOT an issuer-signed MB2 license.
 * Its trust anchor is the issuer-signed MB1 and the original Ed25519 key whose
 * fingerprint is in that license. A recovered installation can carry the same
 * grant in future backups, with its own independently protected local identity.
 * Offline copies cannot be globally counted or revoked in real time. */
const RECOVERY_PREFIX='MBR1'
const RECOVERY_DOMAIN=Buffer.from('MetaBase/MB1/offline-business-recovery/v1\0','utf8')
const MAX_TOKEN=8192
const POLICY='BUSINESS_RECOVERY_OFFLINE' as const

interface RecoveryGrantBody {
  version:1
  policy:typeof POLICY
  license:string
  originalPublicKey:string
  grantedAt:string
}
interface OriginalDeviceProof {
  installationIdHash:string
  publicKeyFingerprint:string
  publicKeyPem:string
}

export function isPortableAuthorizationToken(token:string):boolean {
  return typeof token==='string'&&token.length<=MAX_TOKEN&&(token.startsWith('MB2.')||token.startsWith(RECOVERY_PREFIX+'.'))
}
export function isRecoveryAuthorizationToken(token:string):boolean {
  return typeof token==='string'&&token.startsWith(RECOVERY_PREFIX+'.')
}
function reject():never {throw new Error('RECOVERY_AUTHORIZATION_INVALID')}
function canonical(body:RecoveryGrantBody):string {
  return JSON.stringify({version:body.version,policy:body.policy,license:body.license,originalPublicKey:body.originalPublicKey,grantedAt:body.grantedAt})
}
function decode(value:string,limit:number):Buffer {
  if(!value||value.length>Math.ceil(limit*4/3)||!/^[A-Za-z0-9_-]+$/.test(value))return reject()
  const bytes=Buffer.from(value,'base64url')
  if(bytes.length>limit||bytes.toString('base64url')!==value)return reject()
  return bytes
}
function signingMessage(bytes:Buffer):Buffer {
  // Fixed-length digest keeps the existing installation signer within its input
  // limit; explicit domain separation prevents cross-protocol signatures.
  return Buffer.concat([RECOVERY_DOMAIN,createHash('sha256').update(bytes).digest()])
}
function assertFullSuite(features:readonly string[]):void {
  if(!features.includes(LICENSE_FULL_SUITE_FEATURE))throw new Error('PORTABLE_LICENSE_FEATURE_REQUIRED')
}
function checkedDate(value:string):number {
  const n=Date.parse(value)
  if(!Number.isFinite(n)||new Date(n).toISOString()!==value)return reject()
  return n
}

/** Verify signatures and original grant validity, without enforcing today's date.
 * This also permits read-only inspection of expired backups. This function
 * never makes or changes any issuer signature or installs a local license. */
export function verifyPortableAuthorization(token:string):PortableLicenseClaims {
  if(!isPortableAuthorizationToken(token))return reject()
  if(!isRecoveryAuthorizationToken(token))return verifyPortableLicenseSignature(token)
  const parts=token.split('.')
  if(parts.length!==3||parts[0]!==RECOVERY_PREFIX)return reject()
  const bytes=decode(parts[1],6144),signature=decode(parts[2],64)
  if(signature.length!==64)return reject()
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)
  const value:unknown=JSON.parse(text)
  if(!value||typeof value!=='object'||Array.isArray(value))return reject()
  const body=value as RecoveryGrantBody
  if(Object.keys(body).length!==5||body.version!==1||body.policy!==POLICY||
     typeof body.license!=='string'||!body.license.startsWith('MB1.')||
     typeof body.originalPublicKey!=='string'||typeof body.grantedAt!=='string'||
     canonical(body)!==text)return reject()
  const root=verifyLicenseSignature(body.license)
  assertLicenseNotRevoked(root.licenseId)
  const time=checkedDate(body.grantedAt)
  if(time<Date.parse(root.notBefore)||time>=Date.parse(root.expiresAt))return reject()
  const der=decode(body.originalPublicKey,128)
  const key=createPublicKey({key:der,type:'spki',format:'der'})
  if(key.asymmetricKeyType!=='ed25519'||
     !Buffer.from(key.export({type:'spki',format:'der'})).equals(der)||
     createHash('sha256').update(der).digest('hex')!==root.devicePublicKeyFingerprint||
     !verify(null,signingMessage(bytes),key,signature))return reject()
  // Normalized claims for the existing portable recovery pipeline only. This is
  // NOT a token or a new license. All limits/dates come from the original MB1.
  return Object.freeze({version:2,licenseId:root.licenseId,keyId:root.keyId,
    tenantId:root.tenantId,edition:root.edition,features:Object.freeze([...root.features]),
    maxUsers:root.maxUsers,issuedAt:root.issuedAt,notBefore:root.notBefore,
    expiresAt:root.expiresAt,transferPolicy:'BUSINESS_PORTABLE_OFFLINE'})
}

/** Called only by the trusted main-process backup runtime after verifying its
 * active license, owner and authenticator. The original private key never
 * enters the archive or leaves the secure installation signer. */
export async function createRecoveryAuthorization(
  token:string,tenantId:string,identity:OriginalDeviceProof,
  signProof:(message:Buffer)=>Promise<Buffer>,nowMs=Date.now()
):Promise<string>{
  const root=verifyLicenseSignature(token)
  assertLicenseNotRevoked(root.licenseId)
  if(root.tenantId!==tenantId||root.installationIdHash!==identity.installationIdHash||
     root.devicePublicKeyFingerprint!==identity.publicKeyFingerprint||
     !Number.isSafeInteger(nowMs)||nowMs<Date.parse(root.notBefore)||nowMs>=Date.parse(root.expiresAt))return reject()
  const key=createPublicKey(identity.publicKeyPem)
  const der=Buffer.from(key.export({type:'spki',format:'der'}))
  if(key.asymmetricKeyType!=='ed25519'||createHash('sha256').update(der).digest('hex')!==root.devicePublicKeyFingerprint)return reject()
  const body:RecoveryGrantBody={version:1,policy:POLICY,license:token,originalPublicKey:der.toString('base64url'),grantedAt:new Date(nowMs).toISOString()}
  const bytes=Buffer.from(canonical(body),'utf8')
  const signature=await signProof(signingMessage(bytes))
  if(signature.length!==64)return reject()
  const grant=[RECOVERY_PREFIX,bytes.toString('base64url'),signature.toString('base64url')].join('.')
  // Verify the just-created grant before passing it to an archive worker.
  validatePortableEntitlement(grant,tenantId,nowMs)
  return grant
}

export function validatePortableEntitlement(token:string,tenantId:string,nowMs=Date.now(),lastTrustedMs?:number):PortableLicenseClaims {
  const claims=verifyPortableAuthorization(token)
  assertLicenseNotRevoked(claims.licenseId)
  if(claims.tenantId!==tenantId)throw new Error('TENANT_MISMATCH')
  if(!Number.isSafeInteger(nowMs)||nowMs<0||(lastTrustedMs!==undefined&&(!Number.isSafeInteger(lastTrustedMs)||lastTrustedMs<0||nowMs<lastTrustedMs)))throw new Error('CLOCK_UNTRUSTED')
  if(nowMs<Date.parse(claims.notBefore)||nowMs>=Date.parse(claims.expiresAt))throw new Error('PORTABLE_LICENSE_OUTSIDE_VALIDITY')
  // MB2 keeps its existing full-suite policy. A delegated MB1 retains exactly
  // the original licensed features, including any restricted feature set.
  if(!isRecoveryAuthorizationToken(token))assertFullSuite(claims.features)
  return claims
}
