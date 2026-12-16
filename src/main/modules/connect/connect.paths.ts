// src/main/modules/connect/connect.paths.ts
import { createHash } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { getSecurityDirectory } from '../../database/paths'
import { safeDirectory } from '../backup/backup.local-paths'
import type { ConnectBinding } from './connect.identity'
export async function connectPaths(binding: ConnectBinding): Promise<{ identity: string; trust: string; cloudCredential:string }> {
  // Keep Connect metadata outside the active/retired vault: restore cannot revive a revoked trust file.
  const security = await safeDirectory(getSecurityDirectory())
  const parent = await safeDirectory(dirname(security))
  const scope = createHash('sha256').update('metabase-connect-scope-v1\0').update(JSON.stringify([binding.tenantId,binding.deviceId])).digest('hex')
  const root = join(parent, 'connect-v1')
  const directory = join(root, scope)
  for (const path of [root,directory]) {
    await mkdir(path, { mode: 0o700 }).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'EEXIST') throw e })
    await safeDirectory(path)
  }
  return { identity: join(directory, 'identity.dat'), trust: join(directory, 'trust.dat'), cloudCredential:join(directory,'cloud-auth.dat') }
}
