import { dirname, join } from 'node:path'
import { lstat, readdir, rmdir, unlink } from 'node:fs/promises'
import { assertDirectoryChain, statPresent, unsafe, type ResetTarget } from './factory-reset.paths'

interface Entry { path: string; kind: 'file' | 'directory'; dev: number; ino: number; nlink: number }
async function inspect(target: ResetTarget): Promise<Entry[]> {
  if (!await assertDirectoryChain(dirname(target.path))) return []
  const out: Entry[] = []
  async function visit(path: string, kind: ResetTarget['kind'] | 'any'): Promise<void> {
    const info = await statPresent(path)
    if (!info) return
    // External backups are never discarded, even if placed in an unusual local folder.
    // Refuse the entire reset before any deletion if an owned tree overlaps a backup.
    if (info.isSymbolicLink() || /\.mbbackup$/i.test(path)) return unsafe()
    if (info.isDirectory() && kind !== 'file') {
      for (const name of await readdir(path)) await visit(join(path,name),'any')
      out.push({path,kind:'directory',dev:info.dev,ino:info.ino,nlink:info.nlink})
    } else if (info.isFile() && kind !== 'tree') {
      out.push({path,kind:'file',dev:info.dev,ino:info.ino,nlink:info.nlink})
    } else unsafe()
  }
  await visit(target.path,target.kind)
  return out
}
async function plan(targets: readonly ResetTarget[]): Promise<Entry[]> {
  const entries = new Map<string,Entry>()
  for (const target of targets) for (const item of await inspect(target)) entries.set(item.path,item)
  // An internal bootstrap hardlink may survive an interruption. Only allow
  // hardlinks when every link is accounted for inside the permitted delete set.
  const links = new Map<string,number>()
  for (const entry of entries.values()) if (entry.kind === 'file' && entry.nlink > 1) {
    if (!entry.ino) return unsafe()
    const key = `${entry.dev}:${entry.ino}`
    links.set(key,(links.get(key) ?? 0)+1)
  }
  for (const entry of entries.values()) if (entry.kind === 'file' && entry.nlink > 1 &&
      links.get(`${entry.dev}:${entry.ino}`) !== entry.nlink) return unsafe()
  return [...entries.values()]
}
export async function validateWipe(targets: readonly ResetTarget[]): Promise<void> { await plan(targets) }
export async function wipeTargets(targets: readonly ResetTarget[]): Promise<void> {
  const entries = await plan(targets) // Full preflight before the first unlink.
  for (const entry of entries) {
    if (!await assertDirectoryChain(dirname(entry.path))) continue
    const current = await statPresent(entry.path)
    if (!current) continue
    if (current.isSymbolicLink() || current.dev !== entry.dev || current.ino !== entry.ino ||
        current.nlink > entry.nlink || (entry.kind === 'directory' ? !current.isDirectory() : !current.isFile())) return unsafe()
    if (entry.kind === 'directory') await rmdir(entry.path)
    else await unlink(entry.path)
  }
  // No force-recursive delete. Missing files are only accepted after validation.
  for (const {path} of targets) if (await assertDirectoryChain(dirname(path)) && await lstat(path).catch(e => {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw e
  })) return unsafe()
}
