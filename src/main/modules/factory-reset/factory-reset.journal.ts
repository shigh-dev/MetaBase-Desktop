import { dirname } from 'node:path'
import { unlink } from 'node:fs/promises'
import { assertDirectoryChain, assertNoRecovery, markerPath, resetTargets, scopeHash, statPresent, validIdentity, unsafe,
  type ResetRoots, type ResetIdentity } from './factory-reset.paths'
import { validateWipe, wipeTargets } from './factory-reset.wipe'

interface ResetJournal { version: 1; purpose: 'metabase-factory-reset'; scope: string; identity: ResetIdentity }
export interface ResetJournalIO {
  supported: boolean
  read(path: string): Promise<unknown>
  write(path: string, value: unknown): Promise<void>
}
export function parseResetJournal(value: unknown, roots: ResetRoots): ResetJournal {
  if (!value || typeof value !== 'object') return unsafe()
  const j = value as ResetJournal
  if (Object.keys(j).length !== 4 || j.version !== 1 || j.purpose !== 'metabase-factory-reset' ||
      j.scope !== scopeHash(roots) || !validIdentity(j.identity)) return unsafe()
  return j
}

async function markerEntry(roots: ResetRoots) {
  const path = markerPath(roots)
  if (!await assertDirectoryChain(dirname(path))) return null
  const info = await statPresent(path)
  if (info && (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1)) return unsafe()
  return info
}
export async function queueReset(roots: ResetRoots, identity: ResetIdentity, io: ResetJournalIO, preflight: () => void | Promise<void>): Promise<void> {
  if (!io.supported || !await assertDirectoryChain(dirname(markerPath(roots))) ||
      await markerEntry(roots)) return unsafe()
  await assertNoRecovery(roots)
  await validateWipe(await resetTargets(roots,identity))
  await preflight()
  if (await markerEntry(roots)) return unsafe()
  await assertNoRecovery(roots)
  const journal = parseResetJournal({version:1,purpose:'metabase-factory-reset',scope:scopeHash(roots),identity},roots)
  // Atomic, flushed, OS-protected marker outside the destroyed vault. Once
  // committed it cannot be cancelled, and no credentials or arbitrary paths are stored.
  await io.write(markerPath(roots),journal)
}

/** A restart never exposes the workspace until deletion AND fresh initialization succeed.
 * If interrupted, the same immutable authorized marker reruns an idempotent wipe.
 * In particular a partially bootstrapped empty DB can safely be discarded and rebuilt. */
export async function finishPendingReset(roots: ResetRoots, io: ResetJournalIO, initialize: () => Promise<void>): Promise<boolean> {
  if (!await markerEntry(roots)) return false
  if (!io.supported) return unsafe()
  const journal = parseResetJournal(await io.read(markerPath(roots)),roots)
  await assertNoRecovery(roots)
  await wipeTargets(await resetTargets(roots,journal.identity))
  await initialize()
  if (!await markerEntry(roots)) return unsafe()
  await unlink(markerPath(roots))
  return true
}
