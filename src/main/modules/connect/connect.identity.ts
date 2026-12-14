// src/main/modules/connect/connect.identity.ts
import { randomBytes } from 'node:crypto'
import { connectRecord, exactKeys } from '../../../shared/contracts/connect/connect.protocol'
import { readProtectedJson, writeProtectedJson } from '../backup/backup.protector'
export interface ConnectBinding { tenantId: string; deviceId: string }
export function matchesBinding(v: Record<string,unknown>, b: ConnectBinding): boolean { return v.tenantId === b.tenantId && v.deviceId === b.deviceId }
export async function loadConnectSeed(path: string, binding: ConnectBinding, create=true): Promise<Uint8Array> {
  const value = await readProtectedJson(path)
  if (value === null) {
    if(!create)throw new Error('CONNECT_IDENTITY_INVALID')
    const seed = randomBytes(32)
    try { await writeProtectedJson(path, { version: 1, tenantId:binding.tenantId, deviceId:binding.deviceId, seed: seed.toString('base64url') }); return Uint8Array.from(seed) }
    finally { seed.fill(0) }
  }
  return decodeSeed(value,binding)
}
export async function loadExistingConnectSeed(path:string,binding:ConnectBinding):Promise<Uint8Array|null>{
  const value=await readProtectedJson(path)
  return value===null?null:decodeSeed(value,binding)
}
function decodeSeed(value:unknown,binding:ConnectBinding):Uint8Array {
  if (!connectRecord(value) || !exactKeys(value,['version','tenantId','deviceId','seed']) || value.version !== 1 || !matchesBinding(value,binding) || typeof value.seed !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value.seed)) throw new Error('CONNECT_IDENTITY_INVALID')
  const seed = Buffer.from(value.seed,'base64url')
  if (seed.length !== 32 || seed.toString('base64url') !== value.seed) { seed.fill(0); throw new Error('CONNECT_IDENTITY_INVALID') }
  try { return Uint8Array.from(seed) } finally { seed.fill(0) }
}
