// scripts/issue-portable-license.ts

import { createPrivateKey,sign } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { canonicalPortableClaims,isPortableLicenseClaims,PORTABLE_LICENSE_DOMAIN,PORTABLE_LICENSE_PREFIX } from '../src/shared/contracts/license-portable'
import { verifyPortableLicenseSignature } from '../src/main/modules/license/license.portable.crypto'
// Issuer-only tool. Never distribute the private signing key or run inside customer installations.
// Usage: pnpm exec tsx scripts/issue-portable-license.ts <claims.json> <private-key.pem>
const [claimsFile,keyFile,...rest]=process.argv.slice(2)
if(!claimsFile||!keyFile||rest.length)throw new Error('Expected claims file and private signing key')
const claims:unknown=JSON.parse(readFileSync(claimsFile,'utf8'))
if(!isPortableLicenseClaims(claims))throw new Error('Invalid portable license claims')
const pem=readFileSync(keyFile);let token:string
try{const key=createPrivateKey(pem);if(key.asymmetricKeyType!=='ec'||key.asymmetricKeyDetails?.namedCurve!=='prime256v1')throw new Error('Invalid issuer key');const body=Buffer.from(canonicalPortableClaims(claims),'utf8');const sig=sign('sha256',Buffer.concat([Buffer.from(PORTABLE_LICENSE_DOMAIN),body]),{key,dsaEncoding:'ieee-p1363'});token=[PORTABLE_LICENSE_PREFIX,body.toString('base64url'),sig.toString('base64url')].join('.');verifyPortableLicenseSignature(token)}finally{pem.fill(0)}
process.stdout.write(token+'\n')
