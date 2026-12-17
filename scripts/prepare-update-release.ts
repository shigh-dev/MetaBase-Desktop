// scripts/prepare-update-release.ts
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
} from 'node:crypto'
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  createReadStream,
  statSync,
  renameSync,
} from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import {
  product,
  stable,
  releaseRoot,
  artifact,
  publicKey,
} from '../src/main/modules/update/update.config'
import {
  decodeRelease,
  verifyInstaller,
} from '../src/main/modules/update/update.integrity'
import { verifyUpdatePackage } from './verify-update-package'
const folder = join(homedir(), '.metabase-release')
const keyPath = join(folder, 'signing-v1.pem')
const config = 'src/main/modules/update/update.config.ts'
async function secret(prompt: string) {
  if (!process.stdin.isTTY) throw Error('Interactive terminal required')
  const rl = createInterface({
    input: process.stdin,
    output: new Writable({
      write(_data, _encoding, done) {
        done()
      },
    }),
    terminal: true,
  })
  try {
    process.stdout.write(prompt)
    return await rl.question('')
  } finally {
    rl.close()
    process.stdout.write('\n')
  }
}
async function main() {
  const action = process.argv[2]
  if (action === 'check') {
    if (String(publicKey) === 'UNCONFIGURED')
      throw Error('Run pnpm update:init before building the installer')
    if (String(releaseRoot) !== 'https://github.com/shigh-dev/MetaBase-Releases/releases')
      throw Error('Release repository configuration mismatch')
    const trust = createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' })
    if (trust.asymmetricKeyType !== 'ed25519')
      throw Error('Invalid release public key')
    return
  }
  if (!['init', 'sign'].includes(action)) throw Error('Expected init or sign')
  if (action === 'sign') verifyUpdatePackage()
  const pass = await secret(
    'Release key passphrase (hidden, at least 16 characters): ',
  )
  if (pass.length < 16) throw Error('Passphrase too short')
  if (!existsSync(keyPath)) {
    if (action !== 'init' || String(publicKey) !== 'UNCONFIGURED')
      throw Error('Restore the original release key')
    if (pass !== (await secret('Confirm passphrase: ')))
      throw Error('Passphrase mismatch')
    mkdirSync(folder, { recursive: true, mode: 0o700 })
    const pair = generateKeyPairSync('ed25519')
    writeFileSync(
      keyPath,
      pair.privateKey.export({
        type: 'pkcs8',
        format: 'pem',
        cipher: 'aes-256-cbc',
        passphrase: pass,
      }),
      { flag: 'wx', mode: 0o600 },
    )
  }
  const key = createPrivateKey({ key: readFileSync(keyPath), passphrase: pass })
  const pub = createPublicKey(key)
    .export({ format: 'der', type: 'spki' })
    .toString('base64')
  if (
    key.asymmetricKeyType !== 'ed25519' ||
    (String(publicKey) !== 'UNCONFIGURED' && pub !== publicKey)
  )
    throw Error('Release key mismatch')
  if (action === 'init') {
    if (String(publicKey) === 'UNCONFIGURED') {
      const content = readFileSync(config, 'utf8')
      if (!content.includes('UNCONFIGURED')) throw Error('Unexpected config')
      writeFileSync(config + '.tmp', content.replace('UNCONFIGURED', pub), {
        flag: 'wx',
      })
      renameSync(config + '.tmp', config)
    }
    console.log('Key ready. Back up the encrypted key privately:', keyPath)
    return
  }
  if (pub !== publicKey) throw Error('Initialize the release key first')
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
  if (!stable.test(version)) throw Error('Stable version required')
  const file = artifact(version),
    path = join('dist', file)
  const hash = createHash('sha512')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  const sha512 = hash.digest('base64')
  const yml = readFileSync('dist/latest.yml', 'utf8')
  if (
    !yml.split(/\r?\n/).includes('version: ' + version) ||
    !yml.includes('path: ' + file) ||
    !yml.includes('sha512: ' + sha512) ||
    !statSync(path + '.blockmap').size
  )
    throw Error('Release assets do not match')
  const notes = process.env.METABASE_RELEASE_NOTES ?? ''
  const payload = JSON.stringify({
    app: product,
    version,
    arch: 'x64',
    size: statSync(path).size,
    sha512,
    notes,
    date: new Date().toISOString(),
  })
  const raw = JSON.stringify({
    payload,
    signature: sign(null, Buffer.from(payload), key).toString('base64'),
  })
  if (Buffer.byteLength(raw) > 32768) throw Error('Release notes too long')
  await verifyInstaller(path, decodeRelease(raw, pub, 'x64'))
  writeFileSync('dist/metabase-update.json', raw)
  console.log(
    'Upload to v' + version + ':',
    file,
    file + '.blockmap',
    'latest.yml',
    'metabase-update.json',
  )
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : 'Release failed')
  process.exitCode = 1
})
