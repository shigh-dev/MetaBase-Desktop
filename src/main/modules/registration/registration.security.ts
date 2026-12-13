// src/main/modules/registration/registration.security.ts

import { app, safeStorage } from 'electron'
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  sign,
  verify
} from 'node:crypto'
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  linkSync,
  writeFileSync
} from 'node:fs'
import { join, isAbsolute } from 'node:path'
import { getSecurityDirectory } from '../../database/paths'
import * as argon2 from 'argon2'
import { isRegistrationPassword } from '../../../shared/contracts/registration'

export type RegistrationFailureCode =
  | 'CLOSED'
  | 'BLOCKED'
  | 'BUSY'
  | 'INVALID_PASSWORD'
  | 'UNAVAILABLE'

export class RegistrationFailure extends Error {
  constructor(public readonly code: RegistrationFailureCode) {
    super(code)
    this.name = 'RegistrationFailure'
  }
}

export interface InstallationIdentity {
  deviceId: string
  installationIdHash: string
  publicKeyPem: string
  publicKeyFingerprint: string
}

interface StoredDevice {
  version: 1
  installationId: string
  deviceId: string
  publicKeyPem: string
  encryptedPrivateKey: string
}

const DEVICE_FILE = 'installation-device.json'
const SEAL_FILE = 'registration-complete.dat'
const PENDING_FILE = 'registration-pending.dat'

const ATTEMPT_WINDOW_MS = 300_000
const MAX_ATTEMPTS = 3

let attemptWindowStarted = 0
let attemptCount = 0

function digest(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex')
}

function storageDirectory(): string {
  if (!app.isReady() || process.platform !== 'win32') {
    throw new RegistrationFailure('UNAVAILABLE')
  }

  const path = getSecurityDirectory()

  mkdirSync(path, { recursive: true, mode: 0o700 })

  const entry = lstatSync(path)

  if (!entry.isDirectory() || entry.isSymbolicLink()) {
    throw new RegistrationFailure('BLOCKED')
  }

  return path
}

function secureFilePath(name: string): string {
  return join(storageDirectory(), name)
}

function readSecureFile(name: string, directory = storageDirectory()): string | null {
  const path = join(directory, name)
  let entry: ReturnType<typeof lstatSync>
  try {
    entry = lstatSync(path)
  } catch (error: unknown) {
    if (typeof error === 'object' && error !== null &&
        'code' in error && error.code === 'ENOENT') return null
    throw error
  }
  if (!entry.isFile() || entry.isSymbolicLink() ||
      entry.size === 0 || entry.size > 32_768) {
    throw new RegistrationFailure('BLOCKED')
  }
  return readFileSync(path, 'utf8')
}

// Publish a fully written file. An interrupted write must not leave a partial
// device, seal or pending registration file at its final name.
function writeSecureFile(name: string, content: string, replace = false): void {
  const path = secureFilePath(name)
  const temporary = `${path}.${randomUUID()}.tmp`
  try {
    writeFileSync(temporary, content, { encoding: 'utf8', flag: 'wx', mode: 0o600, flush: true })
    if (replace) renameSync(temporary, path)
    else linkSync(temporary, path)
  } finally {
    try { unlinkSync(temporary) } catch (error: unknown) {
      if (!(typeof error === 'object' && error !== null &&
          'code' in error && error.code === 'ENOENT')) throw error
    }
  }
}

async function requireEncryption(): Promise<void> {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) {
    throw new RegistrationFailure('UNAVAILABLE')
  }
}

async function encrypt(text: string): Promise<string> {
  await requireEncryption()

  const encrypted = await safeStorage.encryptStringAsync(text)

  return encrypted.toString('base64')
}

async function decrypt(encoded: string): Promise<string> {
  await requireEncryption()

  if (
    encoded.length === 0 ||
    encoded.length > 24_000 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)
  ) {
    throw new RegistrationFailure('BLOCKED')
  }

  const result = await safeStorage.decryptStringAsync(
    Buffer.from(encoded, 'base64')
  )

  return result.result
}

function fingerprint(publicKeyPem: string): string {
  const key = createPublicKey(publicKeyPem)

  if (key.asymmetricKeyType !== 'ed25519') {
    throw new RegistrationFailure('BLOCKED')
  }

  const der = key.export({
    type: 'spki',
    format: 'der'
  })

  return digest(der)
}

function parseStoredDevice(value: unknown): StoredDevice {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value)
  ) {
    throw new RegistrationFailure('BLOCKED')
  }

  const data = value as Record<string, unknown>

  if (
    data.version !== 1 ||
    typeof data.installationId !== 'string' ||
    typeof data.deviceId !== 'string' ||
    typeof data.publicKeyPem !== 'string' ||
    typeof data.encryptedPrivateKey !== 'string' ||
    !/^[0-9a-f-]{36}$/.test(data.installationId) ||
    !/^[0-9a-f-]{36}$/.test(data.deviceId) ||
    data.publicKeyPem.length > 4096
  ) {
    throw new RegistrationFailure('BLOCKED')
  }

  return data as unknown as StoredDevice
}

async function openDeviceRecord(directory?: string): Promise<{
  record: StoredDevice
  privateKeyPem: string
}> {
  const raw = readSecureFile(DEVICE_FILE, directory)

  if (raw === null) {
    throw new RegistrationFailure('BLOCKED')
  }

  try {
    const record = parseStoredDevice(JSON.parse(raw))
    const privateKeyPem = await decrypt(record.encryptedPrivateKey)
    const privateKey = createPrivateKey(privateKeyPem)

    if (privateKey.asymmetricKeyType !== 'ed25519') {
      throw new RegistrationFailure('BLOCKED')
    }

    const derivedPublicKey = createPublicKey(privateKey).export({
      type: 'spki',
      format: 'pem'
    }).toString()

    if (derivedPublicKey !== record.publicKeyPem) {
      throw new RegistrationFailure('BLOCKED')
    }

    const challenge = randomBytes(32)
    const signature = sign(null, challenge, privateKey)

    if (
      !verify(
        null,
        challenge,
        createPublicKey(record.publicKeyPem),
        signature
      )
    ) {
      throw new RegistrationFailure('BLOCKED')
    }

    return { record, privateKeyPem }
  } catch {
    throw new RegistrationFailure('BLOCKED')
  }
}

export async function getExistingInstallationIdentity(directory?: string):
Promise<InstallationIdentity> {
  const { record } = await openDeviceRecord(directory)

  return {
    deviceId: record.deviceId,
    installationIdHash: digest(record.installationId),
    publicKeyPem: record.publicKeyPem,
    publicKeyFingerprint: fingerprint(record.publicKeyPem)
  }
}

export async function ensureInstallationIdentity():
Promise<InstallationIdentity> {
  if (readSecureFile(DEVICE_FILE) !== null) {
    return getExistingInstallationIdentity()
  }

  await requireEncryption()

  const { publicKey, privateKey } = generateKeyPairSync('ed25519')

  const record: StoredDevice = {
    version: 1,
    installationId: randomUUID(),
    deviceId: randomUUID(),
    publicKeyPem: publicKey.export({
      type: 'spki',
      format: 'pem'
    }).toString(),
    encryptedPrivateKey: await encrypt(
      privateKey.export({
        type: 'pkcs8',
        format: 'pem'
      }).toString()
    )
  }

  try {
    writeSecureFile(DEVICE_FILE, JSON.stringify(record))
  } catch {
    throw new RegistrationFailure('BLOCKED')
  }

  return getExistingInstallationIdentity()
}

export async function signInstallationProof(
  message: Buffer
): Promise<Buffer> {
  if (
    !Buffer.isBuffer(message) ||
    message.length < 16 ||
    message.length > 4096
  ) {
    throw new RegistrationFailure('BLOCKED')
  }

  const { privateKeyPem } = await openDeviceRecord()

  return sign(null, message, createPrivateKey(privateKeyPem))
}

export interface RegistrationSeal {
  version: 1
  tenantId: string
  deviceId: string
}

export interface RegistrationIntent extends RegistrationSeal {
  administratorId: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function parseSeal(value: unknown): RegistrationSeal {
  if (typeof value !== 'object' || value === null ||
      !('version' in value) || value.version !== 1 ||
      !('tenantId' in value) || typeof value.tenantId !== 'string' ||
      !UUID.test(value.tenantId) ||
      !('deviceId' in value) || typeof value.deviceId !== 'string' ||
      !UUID.test(value.deviceId)) throw new RegistrationFailure('BLOCKED')
  return { version: 1, tenantId: value.tenantId, deviceId: value.deviceId }
}

export async function getRegistrationSeal(directory?: string): Promise<RegistrationSeal | null> {
  const raw = readSecureFile(SEAL_FILE, directory)
  if (raw === null) return null
  try {
    return parseSeal(JSON.parse(await decrypt(raw)))
  } catch {
    throw new RegistrationFailure('BLOCKED')
  }
}

export async function isRegistrationSealed(): Promise<boolean> {
  return (await getRegistrationSeal()) !== null
}

export async function readRegistrationIntent(): Promise<RegistrationIntent | null> {
  const raw = readSecureFile(PENDING_FILE)
  if (raw === null) return null
  try {
    const value: unknown = JSON.parse(await decrypt(raw))
    const seal = parseSeal(value)
    if (typeof value !== 'object' || value === null ||
        !('administratorId' in value) || typeof value.administratorId !== 'string' ||
        !UUID.test(value.administratorId)) throw new RegistrationFailure('BLOCKED')
    return { ...seal, administratorId: value.administratorId }
  } catch {
    throw new RegistrationFailure('BLOCKED')
  }
}

export async function writeRegistrationIntent(intent: RegistrationIntent): Promise<void> {
  if (await isRegistrationSealed()) throw new RegistrationFailure('CLOSED')
  // Only the registration service calls this, after proving the database empty.
  writeSecureFile(PENDING_FILE, await encrypt(JSON.stringify(intent)), true)
}

export async function sealRegistration(tenantId: string, deviceId: string): Promise<void> {
  const existing = await getRegistrationSeal()
  if (existing) {
    if (existing.tenantId === tenantId && existing.deviceId === deviceId) return
    throw new RegistrationFailure('CLOSED')
  }
  try {
    writeSecureFile(SEAL_FILE, await encrypt(JSON.stringify({ version: 1, tenantId, deviceId })))
  } catch {
    throw new RegistrationFailure('BLOCKED')
  }
}

export function clearRegistrationIntent(): void {
  try { unlinkSync(secureFilePath(PENDING_FILE)) } catch (error: unknown) {
    if (!(typeof error === 'object' && error !== null &&
        'code' in error && error.code === 'ENOENT')) throw error
  }
}

export function enforceRegistrationRateLimit(): void {
  const now = performance.now()

  if (now - attemptWindowStarted >= ATTEMPT_WINDOW_MS) {
    attemptWindowStarted = now
    attemptCount = 0
  }

  if (++attemptCount > MAX_ATTEMPTS) {
    throw new RegistrationFailure('BUSY')
  }
}

export async function hashAdministratorPassword(
  password: string,
  _username: string
): Promise<string> {
  if (!isRegistrationPassword(password)) {
    throw new RegistrationFailure('INVALID_PASSWORD')
  }

  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 65_536,
    timeCost: 3,
    parallelism: 1,
    hashLength: 32
  })
}

// Recovery-only: the caller supplies a newly created, private staging directory.
// No active security file is replaced by either of these functions.
export async function createRecoveryIdentity(directory: string): Promise<InstallationIdentity> {
  if (!app.isReady() || process.platform !== 'win32' || !isAbsolute(directory)) throw new RegistrationFailure('BLOCKED')
  const entry = lstatSync(directory)
  if (!entry.isDirectory() || entry.isSymbolicLink()) throw new RegistrationFailure('BLOCKED')
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const record: StoredDevice = {
    version: 1, installationId: randomUUID(), deviceId: randomUUID(),
    publicKeyPem: publicKey.export({type:'spki',format:'pem'}).toString(),
    encryptedPrivateKey: await encrypt(privateKey.export({type:'pkcs8',format:'pem'}).toString())
  }
  writeFileSync(join(directory, DEVICE_FILE), JSON.stringify(record), {flag:'wx',mode:0o600,flush:true})
  return getExistingInstallationIdentity(directory)
}

export async function sealRecoveryIdentity(directory: string, tenantId: string, deviceId: string, token: string): Promise<void> {
  if (!app.isReady() || process.platform !== 'win32' || !isAbsolute(directory) || !UUID.test(tenantId) || !UUID.test(deviceId)) throw new RegistrationFailure('BLOCKED')
  const entry = lstatSync(directory)
  if (!entry.isDirectory() || entry.isSymbolicLink() || (await getExistingInstallationIdentity(directory)).deviceId !== deviceId) throw new RegistrationFailure('BLOCKED')
  // The public issuer signature is checked again before creating a local activation.
  const { validatePortableEntitlement } = await import('../license/license.portable.service')
  validatePortableEntitlement(token, tenantId)
  writeFileSync(join(directory, SEAL_FILE), await encrypt(JSON.stringify({version:1,tenantId,deviceId})), {flag:'wx',mode:0o600,flush:true})
  const vault = await safeStorage.encryptStringAsync(JSON.stringify({version:1,tenantId,deviceId,licenseKey:token,lastObservedAt:new Date().toISOString()}))
  if (!vault.length || vault.length > 32768) throw new RegistrationFailure('BLOCKED')
  writeFileSync(join(directory,'license-activation.dat'),vault,{flag:'wx',mode:0o600,flush:true})
}
