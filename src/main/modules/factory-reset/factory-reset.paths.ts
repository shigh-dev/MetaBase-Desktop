import { createHash } from 'node:crypto'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { lstat, readdir, readFile } from 'node:fs/promises'
import { FactoryResetFault } from './factory-reset.security'

// All roots come from the main process, never the renderer or journal.
export interface ResetRoots { database: string; security: string; userData: string; appData: string; development: boolean }
export interface ResetIdentity {
  tenantId: string; deviceId: string; installationHash: string; deviceFingerprint: string; profileIds: string[]
}
export interface ResetTarget { path: string; kind: 'file' | 'tree' }
export const RESET_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const HEX = /^[a-f0-9]{64}$/i
export const unsafe = (): never => { throw new FactoryResetFault('UNSAFE_STORAGE') }
export function validIdentity(value: unknown): value is ResetIdentity {
  if (!value || typeof value !== 'object') return false
  const v = value as ResetIdentity
  return Object.keys(v).length === 5 && [v.tenantId,v.deviceId].every(x => typeof x === 'string' && RESET_UUID.test(x)) &&
    [v.installationHash,v.deviceFingerprint].every(x => typeof x === 'string' && HEX.test(x)) &&
    Array.isArray(v.profileIds) && v.profileIds.length <= 5000 &&
    v.profileIds.every(x => typeof x === 'string' && RESET_UUID.test(x)) &&
    new Set(v.profileIds).size === v.profileIds.length
}
export function scopeHash(roots: ResetRoots): string {
  const paths = [roots.database,roots.security,roots.userData,roots.appData].map(p => {
    if (!isAbsolute(p)) return unsafe()
    const r = resolve(p)
    return process.platform === 'win32' ? r.toLowerCase() : r
  })
  return createHash('sha256').update(JSON.stringify([roots.development,...paths])).digest('hex')
}
export const markerPath = (r: ResetRoots): string => join(dirname(r.security),'factory-reset-pending-v1.dat')
export async function statPresent(path: string) {
  try { return await lstat(path) }
  catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e }
}
// Check top down, even when the leaf does not exist (junctions are symlinks in Node).
export async function assertDirectoryChain(path: string): Promise<boolean> {
  if (!isAbsolute(path)) return unsafe()
  const dirs: string[] = []
  for (let p = resolve(path); ; p = dirname(p)) { dirs.unshift(p); if (dirname(p) === p) break }
  for (const p of dirs) {
    const entry = await statPresent(p)
    if (!entry) return false
    if (!entry.isDirectory() || entry.isSymbolicLink()) return unsafe()
  }
  return true
}
export async function names(path: string): Promise<string[]> {
  return await assertDirectoryChain(path) ? await readdir(path) : []
}
export async function assertNoRecovery(roots: ResetRoots): Promise<void> {
  if (!await assertDirectoryChain(dirname(roots.security))) return
  for (const name of ['recovery-local-v1.dat','recovery-pending-v1.dat'])
    if (await statPresent(join(dirname(roots.security),name))) throw new FactoryResetFault('BUSY')
}
const uuidSource = RESET_UUID.source.replace(/^\^|\$$/g,'')
const oldDb = new RegExp('^\\.(?:local-)?recovery-' + uuidSource + '\\.(?:staged|previous|rejected)(?:-wal|-shm|-journal)?$', 'i')
const oldVault = new RegExp('^\\.recovery-' + uuidSource + '\\.(?:staged|previous)$','i')
const bootstrapFile = new RegExp('^\\.metabase-bootstrap-' + uuidSource + '\\.db(?:-wal|-shm|-journal)?$','i')
const retired = new RegExp('^(?:retired|import)-' + uuidSource + '$','i')
const resetPartial = new RegExp('^factory-reset-pending-v1\\.dat\\.' + uuidSource + '\\.partial$','i')
const markerArtifact = new RegExp('^recovery-(?:local|pending)-v1\\.dat(?:\\.rejected-' + uuidSource + '|\\.' + uuidSource + '\\.partial)$','i')
const requestTemp = new RegExp('^activation-request\\.' + uuidSource + '\\.tmp$','i')
const protectedPartial = new RegExp('^attempts\\.dat\\.' + uuidSource + '\\.partial$','i')
export function connectScope(tenantId: string, deviceId: string): string {
  return createHash('sha256').update('metabase-connect-scope-v1\0').update(JSON.stringify([tenantId,deviceId])).digest('hex')
}
async function matchingRequest(path: string, identity: ResetIdentity): Promise<boolean> {
  const info = await statPresent(path)
  if (!info) return false
  if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1 || info.size > 64 * 1024) return unsafe()
  // A public request belonging to another installation must not be removed.
  let v: Record<string, unknown>
  try { v = JSON.parse(await readFile(path,'utf8')) as Record<string, unknown> } catch { return false }
  return !!v && v.tenantId === identity.tenantId && v.installationIdHash === identity.installationHash &&
    v.devicePublicKeyFingerprint === identity.deviceFingerprint
}
export async function resetTargets(roots: ResetRoots, identity: ResetIdentity): Promise<ResetTarget[]> {
  if (!validIdentity(identity)) return unsafe()
  scopeHash(roots)
  await assertNoRecovery(roots)
  const result: ResetTarget[] = []
  const file = (path: string) => result.push({path,kind:'file'})
  const tree = (path: string) => result.push({path,kind:'tree'})
  // No whole userData, appData, data, or project directory is ever recursively deleted.
  const db = roots.database, dbDir = dirname(db), security = roots.security, parent = dirname(security)
  for (const name of await names(dbDir)) {
    if ((name.startsWith(basename(db)) && oldDb.test(name.slice(basename(db).length))) || bootstrapFile.test(name)) file(join(dbDir,name))
  }
  // Unlink the main DB first: if an external Windows process still holds it,
  // stop before touching its WAL or journal. No live SQLite handle is used here.
  for (const suffix of ['','-wal','-shm','-journal']) file(db+suffix)
  for (const name of await names(parent)) {
    if (name.startsWith(basename(security)) && oldVault.test(name.slice(basename(security).length))) tree(join(parent,name))
    // Retired vaults in THIS development project's private installation scope.
    else if (roots.development && retired.test(name)) tree(join(parent,name))
    else if (markerArtifact.test(name) || resetPartial.test(name)) file(join(parent,name))
  }
  tree(security)
  tree(join(parent,'connect-v1',connectScope(identity.tenantId,identity.deviceId)))
  tree(join(roots.userData,'media','products',identity.tenantId))
  for (const id of identity.profileIds) for (const suffix of ['.jpg','-thumb.jpg'])
    file(join(roots.userData,'media','user-profile',id+suffix))
  for (const name of ['appearance.json','language.json']) file(join(roots.userData,'settings',name))
  for (const folder of ['backup-auth-v1','backup-inspection-v1']) {
    const dir = join(roots.userData,folder)
    for (const name of await names(dir)) {
      if (name === 'attempts.dat' || protectedPartial.test(name)) file(join(dir,name))
      else if (folder === 'backup-inspection-v1' && /^restore-[A-Za-z0-9]{6}$/.test(name)) tree(join(dir,name))
    }
  }
  const publicRoot = join(roots.appData,'MetaBase')
  for (const name of await names(publicRoot)) {
    if (name !== 'activation-request.json' && !requestTemp.test(name)) continue
    const path = join(publicRoot,name)
    if (await matchingRequest(path,identity)) file(path)
  }
  return result
}
