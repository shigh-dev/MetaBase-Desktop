// scripts/verify-update-package.ts

import { createRequire } from 'node:module'
import {
  existsSync,
  readFileSync,
  statSync,
} from 'node:fs'
import { join, normalize } from 'node:path'

import {
  publicKey,
  releaseRoot,
  stable,
} from '../src/main/modules/update/update.config'

interface Asar {
  listPackage(path: string): string[]
  extractFile(path: string, file: string): Buffer
}

export function verifyUpdatePackage(): void {
  if (
    String(publicKey) === 'UNCONFIGURED' ||
    String(releaseRoot) !==
      'https://github.com/shigh-dev/MetaBase-Releases/releases'
  ) {
    throw Error(
      'Release key or repository is not configured',
    )
  }

  const root = join(
    'dist',
    'win-unpacked',
    'resources',
  )

  const archive = join(root, 'app.asar')

  if (!existsSync(archive)) {
    throw Error('Packaged app.asar is missing')
  }

  const require = createRequire(
    join(process.cwd(), 'package.json'),
  )

  const builder = createRequire(
    require.resolve('electron-builder/package.json'),
  )

  const appBuilder = createRequire(
    builder.resolve('app-builder-lib/package.json'),
  )

  const asar = appBuilder('@electron/asar') as Asar

  // Normalize archive paths for consistent matching.
  const entries = asar.listPackage(archive).map((entry) =>
    entry.replace(/\\/g, '/').replace(/^\//, ''),
  )

  // Use platform-native separators when reading ASAR files.
  // Required because ASAR internally splits paths using path.sep.
  const extract = (entry: string): Buffer => {
    return asar.extractFile(
      archive,
      normalize(entry),
    )
  }

  // 1. Verify packaged application identity and version.
  const pkg = JSON.parse(
    readFileSync('package.json', 'utf8'),
  )

  const packaged = JSON.parse(
    extract('package.json').toString('utf8'),
  )

  if (
    pkg.name !== 'metabase' ||
    typeof pkg.version !== 'string' ||
    !stable.test(pkg.version) ||
    packaged.name !== pkg.name ||
    packaged.version !== pkg.version
  ) {
    throw Error(
      'Packaged project version differs from package.json',
    )
  }

  // 2. Verify essential Prisma SQLite runtime files.
  const requiredPrismaFiles = [
    'query_compiler_fast_bg.sqlite.mjs',
    'query_compiler_fast_bg.sqlite.wasm-base64.mjs',
  ]

  for (const name of requiredPrismaFiles) {
    const entry = entries.find((path) =>
      path.endsWith(
        '/@prisma/client/runtime/' + name,
      ),
    )

    if (!entry) {
      throw Error(
        'Packaged Prisma runtime missing: ' + name,
      )
    }

    const content = extract(entry)

    if (content.byteLength === 0) {
      throw Error(
        'Packaged Prisma runtime is empty: ' + name,
      )
    }
  }

  // 3. Verify the unpacked native SQLite binary.
  const native = entries.find((path) =>
    path.endsWith(
      '/better-sqlite3/build/Release/better_sqlite3.node',
    ),
  )

  if (!native) {
    throw Error(
      'Packaged better-sqlite3 native binary missing',
    )
  }

  const nativePath = join(
    root,
    'app.asar.unpacked',
    normalize(native),
  )

  if (!existsSync(nativePath)) {
    throw Error(
      'Unpacked better-sqlite3 native binary missing',
    )
  }

  const nativeInfo = statSync(nativePath)

  if (!nativeInfo.isFile() || nativeInfo.size === 0) {
    throw Error(
      'Unpacked better-sqlite3 native binary is invalid',
    )
  }

  // 4. Verify compiled release trust configuration.
  const code = entries.filter((path) =>
    /^out\/main\/.*\.js$/.test(path),
  )

  let keyFound = false
  let repositoryFound = false

  for (const entry of code) {
    const content = extract(entry).toString('utf8')

    if (content.includes(publicKey)) {
      keyFound = true
    }

    if (content.includes(releaseRoot)) {
      repositoryFound = true
    }

    if (keyFound && repositoryFound) {
      break
    }
  }

  if (!keyFound || !repositoryFound) {
    throw Error(
      'Packaged release key or repository differs from source',
    )
  }

  // 5. Verify packaged GitHub update configuration.
  const metadata = readFileSync(
    join(root, 'app-update.yml'),
    'utf8',
  )

  if (
    !/^provider:\s*github\s*$/m.test(metadata) ||
    !/^owner:\s*shigh-dev\s*$/m.test(metadata) ||
    !/^repo:\s*MetaBase-Releases\s*$/m.test(metadata)
  ) {
    throw Error(
      'Packaged update configuration mismatch',
    )
  }

  console.log(
    '[OK] Packaged version, Prisma runtime, native SQLite and release trust configuration verified.',
  )
}