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
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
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

  const path = join(app.getPath('userData'), 'security')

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

function readSecureFile(name: string): string | null {
  const path = secureFilePath(name)

  if (!existsSync(path)) {
    return null
  }

  const entry = lstatSync(path)

  if (
    !entry.isFile() ||
    entry.isSymbolicLink() ||
    entry.size === 0 ||
    entry.size > 32_768
  ) {
    throw new RegistrationFailure('BLOCKED')
  }

  return readFileSync(path, 'utf8')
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

async function openDeviceRecord(): Promise<{
  record: StoredDevice
  privateKeyPem: string
}> {
  const raw = readSecureFile(DEVICE_FILE)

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

export async function getExistingInstallationIdentity():
Promise<InstallationIdentity> {
  const { record } = await openDeviceRecord()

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
    writeFileSync(
      secureFilePath(DEVICE_FILE),
      JSON.stringify(record),
      {
        encoding: 'utf8',
        flag: 'wx',
        mode: 0o600
      }
    )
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

export async function isRegistrationSealed(): Promise<boolean> {
  const raw = readSecureFile(SEAL_FILE)

  if (raw === null) {
    return false
  }

  try {
    const value: unknown = JSON.parse(await decrypt(raw))

    if (
      typeof value !== 'object' ||
      value === null ||
      !('version' in value) ||
      value.version !== 1 ||
      !('tenantId' in value) ||
      typeof value.tenantId !== 'string' ||
      !('deviceId' in value) ||
      typeof value.deviceId !== 'string'
    ) {
      throw new Error('INVALID_SEAL')
    }

    return true
  } catch {
    throw new RegistrationFailure('BLOCKED')
  }
}

export async function sealRegistration(
  tenantId: string,
  deviceId: string
): Promise<void> {
  if (await isRegistrationSealed()) {
    throw new RegistrationFailure('CLOSED')
  }

  const encrypted = await encrypt(
    JSON.stringify({
      version: 1,
      tenantId,
      deviceId
    })
  )

  try {
    writeFileSync(secureFilePath(SEAL_FILE), encrypted, {
      encoding: 'utf8',
      flag: 'wx',
      mode: 0o600
    })
  } catch {
    throw new RegistrationFailure('BLOCKED')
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
  username: string
): Promise<string> {
  const normalized = password.toLowerCase()

  if (
    !isRegistrationPassword(password) ||
    normalized.includes(username) ||
    /^(.)\1{11,}$/u.test(password) ||
    /^(?:password|123456|qwerty|admin|metabase)/i.test(password)
  ) {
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