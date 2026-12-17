// src/main/modules/update/update.integrity.ts
import { createHash, createPublicKey, verify } from 'node:crypto'
import { lstat } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { basename } from 'node:path'
import { product, publicKey, stable, artifact } from './update.config'
export interface Release {
  app: string
  arch: string
  version: string
  size: number
  sha512: string
  notes: string
  date: string
}
export function decodeRelease(
  raw: string,
  key: string = publicKey,
  arch: string = process.arch,
): Release {
  if (key === 'UNCONFIGURED') throw Error('UPDATE_CONFIG')
  try {
    const { payload, signature } = JSON.parse(raw)
    if (
      typeof payload !== 'string' ||
      typeof signature !== 'string' ||
      !/^([A-Za-z0-9+/]{86})==$/.test(signature) ||
      payload.length > 20000
    )
      throw Error()
    const trust = createPublicKey({
      key: Buffer.from(key, 'base64'),
      format: 'der',
      type: 'spki',
    })
    if (
      trust.asymmetricKeyType !== 'ed25519' ||
      !verify(
        null,
        Buffer.from(payload),
        trust,
        Buffer.from(signature, 'base64'),
      )
    )
      throw Error()
    const r: Release = JSON.parse(payload)
    if (
      r.app !== product ||
      r.arch !== arch ||
      typeof r.version !== 'string' ||
      !stable.test(r.version) ||
      !Number.isSafeInteger(r.size) ||
      r.size <= 0 ||
      r.size >= 2147483648 ||
      typeof r.sha512 !== 'string' ||
      !/^([A-Za-z0-9+/]{86})==$/.test(r.sha512) ||
      typeof r.notes !== 'string' ||
      r.notes.length > 3000 ||
      typeof r.date !== 'string' ||
      !Number.isFinite(Date.parse(r.date))
    )
      throw Error()
    return r
  } catch {
    throw Error('UPDATE_INVALID')
  }
}
export async function verifyInstaller(path: string, r: Release): Promise<void> {
  const info = await lstat(path)
  if (
    !info.isFile() ||
    info.size !== r.size ||
    basename(path) !== artifact(r.version)
  )
    throw Error('UPDATE_INVALID')
  const hash = createHash('sha512')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  if (hash.digest('base64') !== r.sha512) throw Error('UPDATE_INVALID')
}
