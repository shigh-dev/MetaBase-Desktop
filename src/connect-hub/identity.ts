// src/connect-hub/identity.ts
import { randomBytes } from 'node:crypto'
import { lstat,readFile,writeFile } from 'node:fs/promises'
import { generateKeyPairFromSeed } from '@libp2p/crypto/keys'
export async function loadHubIdentity(path:string){
  try{await lstat(path)}catch(error){
    if(!(error instanceof Error&&'code' in error&&error.code==='ENOENT'))throw error
    const seed=randomBytes(32)
    try{await writeFile(path,seed,{flag:'wx',mode:0o600,flush:true})}catch(e){if(!(e instanceof Error&&'code' in e&&e.code==='EEXIST'))throw e}finally{seed.fill(0)}
  }
  const stat=await lstat(path)
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size!==32||(process.platform!=='win32'&&(stat.mode&0o077)!==0))throw new Error('HUB_IDENTITY_INVALID')
  const seed=await readFile(path)
  try{if(seed.length!==32)throw new Error('HUB_IDENTITY_INVALID');return await generateKeyPairFromSeed('Ed25519',seed)}finally{seed.fill(0)}
}
