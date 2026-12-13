// src/main/modules/license/license.portable.crypto.ts

import { createPublicKey, verify } from 'node:crypto'
import { canonicalPortableClaims, isPortableLicenseClaims, PORTABLE_LICENSE_DOMAIN, PORTABLE_LICENSE_PREFIX, type PortableLicenseClaims } from '../../../shared/contracts/license-portable'
// Same public trust anchor as MB1, with a separate signature domain. Never embeds issuer secrets.
const ISSUERS: Readonly<Record<string,string>> = Object.freeze({
  'metabase-owner-p256-2026': '-----BEGIN PUBLIC KEY-----\nMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEmCVYK6mVKyZ2f3c+f+hVUsOdw8WE\nAHOtOPV910mMa0i+eiC7Z6b8mkVy+Vdhrq/LLpXM17/FZzDybeP1vjItjQ==\n-----END PUBLIC KEY-----\n'
})
function decode(s: string, max: number): Buffer {
  if (!/^[A-Za-z0-9_-]+$/.test(s) || s.length > Math.ceil(max*4/3)) throw new Error('PORTABLE_LICENSE_INVALID')
  const b = Buffer.from(s,'base64url'); if (b.length > max || b.toString('base64url') !== s) throw new Error('PORTABLE_LICENSE_INVALID'); return b
}
export function verifyPortableLicenseSignature(token: string): PortableLicenseClaims {
  if (typeof token !== 'string' || token.length > 8192) throw new Error('PORTABLE_LICENSE_INVALID')
  const p = token.split('.'); if (p.length !== 3 || p[0] !== PORTABLE_LICENSE_PREFIX) throw new Error('PORTABLE_LICENSE_INVALID')
  const bytes = decode(p[1], 6000), sig = decode(p[2],64)
  const text = new TextDecoder('utf-8',{fatal:true}).decode(bytes)
  const c: unknown = JSON.parse(text)
  if (!isPortableLicenseClaims(c) || canonicalPortableClaims(c) !== text || !Object.hasOwn(ISSUERS,c.keyId) || sig.length !== 64) throw new Error('PORTABLE_LICENSE_INVALID')
  const key = createPublicKey(ISSUERS[c.keyId])
  if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1' || !verify('sha256',Buffer.concat([Buffer.from(PORTABLE_LICENSE_DOMAIN),bytes]),{key,dsaEncoding:'ieee-p1363'},sig)) throw new Error('PORTABLE_LICENSE_INVALID')
  return Object.freeze({...c,features:Object.freeze([...c.features])})
}
