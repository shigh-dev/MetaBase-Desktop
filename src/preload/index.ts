// src/preload/index.ts

import { contextBridge, ipcRenderer } from 'electron'
import { STUDIO_BINARY_CHANNEL,isStudioBinary,type StudioBinaryRequest } from '../shared/contracts/design-studio/design-studio'
import { PRINTING_BINARY_CHANNEL, isPrintArtifactRequest } from '../shared/contracts/printing/printing'
import type { IpcRendererEvent } from 'electron'
import { BUSINESS_EVENT_CHANNEL, isBusinessInvalidation } from '../shared/contracts/business-events/business-events'
import type { BusinessEventsAPI, BusinessEventSubscriber } from '../shared/contracts/business-events/business-events'
import {
  BOOTSTRAP_CONTRACT_VERSION,
  BOOTSTRAP_IPC_CHANNELS
} from '../shared/contracts/bootstrap'
import type { BootstrapStatus } from '../shared/contracts/bootstrap'
import {
  RPC_CHANNEL,
  RPC_PROTOCOL_VERSION,
  isRpcMethod,
  isRpcRequest,
  isRpcResponse
} from '../shared/contracts/rpc'

type ThemeMode = 'light' | 'dark' | 'system'
type ResolvedTheme = 'light' | 'dark'
type Language = 'fa' | 'ps' | 'en'

interface ThemeState {
  mode: ThemeMode
  resolved: ResolvedTheme
}

interface MetaBaseAPI {
  businessEvents: BusinessEventsAPI
  printing: { read: (artifactId: string) => Promise<Uint8Array> }
  designStudio: { read: (request:StudioBinaryRequest) => Promise<Uint8Array> }
  rpc: {
    invoke: <T = unknown>(
      method: string,
      payload: unknown
    ) => Promise<T>
  }
  bootstrap: {
    getStatus: () => Promise<BootstrapStatus>
  }
  theme: {
    get: () => Promise<ThemeState>
    set: (mode: ThemeMode) => Promise<ThemeState>
    subscribe: (
      callback: (state: ThemeState) => void
    ) => () => void
  }
  language: {
    get: () => Promise<Language>
    set: (language: Language) => Promise<Language>
    subscribe: (
      callback: (language: Language) => void
    ) => () => void
  }
}

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  )
}

function isThemeMode(value: unknown): value is ThemeMode {
  return (
    value === 'light' ||
    value === 'dark' ||
    value === 'system'
  )
}

function isThemeState(value: unknown): value is ThemeState {
  return (
    isRecord(value) &&
    isThemeMode(value.mode) &&
    (
      value.resolved === 'light' ||
      value.resolved === 'dark'
    )
  )
}

function isLanguage(value: unknown): value is Language {
  return (
    value === 'fa' ||
    value === 'ps' ||
    value === 'en'
  )
}

function isBootstrapStatus(
  value: unknown
): value is BootstrapStatus {
  if (
    !isRecord(value) ||
    value.contractVersion !== BOOTSTRAP_CONTRACT_VERSION ||
    typeof value.checkedAt !== 'string' ||
    !Number.isFinite(Date.parse(value.checkedAt))
  ) {
    return false
  }

  switch (value.state) {
    case 'SETUP_REQUIRED':
      return (
        value.reason === 'NEW_INSTALLATION' ||
        value.reason === 'SETUP_INCOMPLETE'
      )

    case 'DEVICE_ENROLLMENT_REQUIRED':
      return (
        value.reason === 'DEVICE_UNREGISTERED' ||
        value.reason === 'DEVICE_PENDING_APPROVAL'
      )

    case 'LOGIN_REQUIRED':
      return (
        value.reason === 'NO_SESSION' ||
        value.reason === 'SESSION_EXPIRED' ||
        value.reason === 'SESSION_REVOKED' ||
        value.reason === 'SESSION_LOCKED'
      )

    case 'APP_READY':
      return value.reason === null

    case 'BLOCKED':
      return (
        value.reason === 'DATABASE_UNAVAILABLE' ||
        value.reason === 'DATABASE_MIGRATION_REQUIRED' ||
        value.reason === 'DATABASE_INTEGRITY_FAILED' ||
        value.reason === 'DEVICE_REVOKED' ||
        value.reason === 'DEVICE_COMPROMISED' ||
        value.reason === 'TENANT_INACTIVE' ||
        value.reason === 'INVALID_LOCAL_STATE'
      )

    default:
      return false
  }
}

async function invokeRpc<T>(
  method: string,
  payload: unknown
): Promise<T> {
  if (!isRpcMethod(method)) {
    throw new Error('INVALID_RPC_METHOD')
  }

  if (!globalThis.crypto?.randomUUID) {
    throw new Error('SECURE_RANDOM_UNAVAILABLE')
  }

  const request = {
    version: RPC_PROTOCOL_VERSION,
    requestId: globalThis.crypto.randomUUID(),
    method,
    payload
  }

  if (!isRpcRequest(request)) {
    throw new Error('INVALID_RPC_REQUEST')
  }

  const response: unknown = await ipcRenderer.invoke(
    RPC_CHANNEL,
    request
  )

  if (
    !isRpcResponse(response) ||
    response.requestId !== request.requestId
  ) {
    throw new Error('INVALID_RPC_RESPONSE')
  }

  if (!response.ok) {
    throw new Error(response.error.code)
  }

  return response.data as T
}

async function getBootstrapStatus(): Promise<BootstrapStatus> {
  const result: unknown = await ipcRenderer.invoke(
    BOOTSTRAP_IPC_CHANNELS.GET_STATUS
  )

  if (!isBootstrapStatus(result)) {
    throw new Error('INVALID_BOOTSTRAP_RESPONSE')
  }

  return result
}

async function getTheme(): Promise<ThemeState> {
  const result: unknown = await ipcRenderer.invoke(
    'metabase:theme:get'
  )

  if (!isThemeState(result)) {
    throw new Error('INVALID_THEME_RESPONSE')
  }

  return result
}

async function setTheme(
  mode: ThemeMode
): Promise<ThemeState> {
  if (!isThemeMode(mode)) {
    throw new Error('INVALID_THEME_MODE')
  }

  const result: unknown = await ipcRenderer.invoke(
    'metabase:theme:set',
    mode
  )

  if (!isThemeState(result)) {
    throw new Error('INVALID_THEME_RESPONSE')
  }

  return result
}

async function getLanguage(): Promise<Language> {
  const result: unknown = await ipcRenderer.invoke(
    'metabase:language:get'
  )

  if (!isLanguage(result)) {
    throw new Error('INVALID_LANGUAGE_RESPONSE')
  }

  return result
}

async function setLanguage(
  language: Language
): Promise<Language> {
  if (!isLanguage(language)) {
    throw new Error('INVALID_LANGUAGE')
  }

  const result: unknown = await ipcRenderer.invoke(
    'metabase:language:set',
    language
  )

  if (!isLanguage(result)) {
    throw new Error('INVALID_LANGUAGE_RESPONSE')
  }

  return result
}

function subscribeTheme(
  callback: (state: ThemeState) => void
): () => void {
  if (typeof callback !== 'function') {
    throw new Error('INVALID_THEME_SUBSCRIBER')
  }

  const listener = (
    _event: IpcRendererEvent,
    value: unknown
  ): void => {
    if (isThemeState(value)) {
      callback(value)
    }
  }

  ipcRenderer.on('metabase:theme:updated', listener)

  return (): void => {
    ipcRenderer.removeListener(
      'metabase:theme:updated',
      listener
    )
  }
}

function subscribeLanguage(
  callback: (language: Language) => void
): () => void {
  if (typeof callback !== 'function') {
    throw new Error('INVALID_LANGUAGE_SUBSCRIBER')
  }

  const listener = (
    _event: IpcRendererEvent,
    value: unknown
  ): void => {
    if (isLanguage(value)) {
      callback(value)
    }
  }

  ipcRenderer.on(
    'metabase:language:updated',
    listener
  )

  return (): void => {
    ipcRenderer.removeListener(
      'metabase:language:updated',
      listener
    )
  }
}

const businessSubscribers = new Set<BusinessEventSubscriber>()

function receiveBusinessEvent(_event: IpcRendererEvent, value: unknown): void {
  if (!isBusinessInvalidation(value)) return
  for (const callback of [...businessSubscribers]) {
    try {
      callback({ version: value.version, topics: [...value.topics] })
    } catch {
      console.error('[MetaBase] Business event subscriber failed')
    }
  }
}

function subscribeBusinessEvents(callback: BusinessEventSubscriber): () => void {
  if (typeof callback !== 'function') throw new Error('INVALID_BUSINESS_EVENT_SUBSCRIBER')
  // A distinct wrapper gives each subscription independent cleanup.
  const subscriber: BusinessEventSubscriber = (event) => callback(event)
  if (businessSubscribers.size === 0) {
    ipcRenderer.on(BUSINESS_EVENT_CHANNEL, receiveBusinessEvent)
  }
  businessSubscribers.add(subscriber)
  return (): void => {
    if (!businessSubscribers.delete(subscriber)) return
    if (businessSubscribers.size === 0) {
      ipcRenderer.removeListener(BUSINESS_EVENT_CHANNEL, receiveBusinessEvent)
    }
  }
}

const api: MetaBaseAPI = {
  businessEvents: {
    subscribe: subscribeBusinessEvents
  },

  printing: { read: async (artifactId) => {
    const request = {artifactId}
    if (!isPrintArtifactRequest(request)) throw new Error('INVALID_PRINT_ARTIFACT')
    const value: unknown = await ipcRenderer.invoke(PRINTING_BINARY_CHANNEL, request)
    if (!(value instanceof Uint8Array) || value.byteLength < 5 || value.byteLength > 24*1024*1024) throw new Error('INVALID_PRINT_TRANSFER')
    return value
  } },
  designStudio: { read: async (request) => {
    if(!isStudioBinary(request))throw new Error('INVALID_STUDIO_TRANSFER')
    const value:unknown=await ipcRenderer.invoke(STUDIO_BINARY_CHANNEL,request)
    const max=request.kind==='pdf'?24*1024*1024:620_000
    if(!(value instanceof Uint8Array)||value.byteLength<1||value.byteLength>max)throw new Error('INVALID_STUDIO_TRANSFER')
    if(request.kind==='pdf'&&(value.byteLength<5||String.fromCharCode(...value.subarray(0,5))!=='%PDF-'))throw new Error('INVALID_STUDIO_PDF')
    return value
  } },
  rpc: {
    invoke: invokeRpc
  },

  bootstrap: {
    getStatus: getBootstrapStatus
  },

  theme: {
    get: getTheme,
    set: setTheme,
    subscribe: subscribeTheme
  },

  language: {
    get: getLanguage,
    set: setLanguage,
    subscribe: subscribeLanguage
  }
}

const electronCompatibility = {
  ipcRenderer: {
    send: (channel: 'ping'): void => {
      if (channel !== 'ping') {
        throw new Error('IPC_CHANNEL_NOT_ALLOWED')
      }

      ipcRenderer.send('ping')
    }
  },

  process: {
    versions: {
      electron: process.versions.electron ?? 'unknown',
      chrome: process.versions.chrome ?? 'unknown',
      node: process.versions.node ?? 'unknown'
    }
  }
}

if (!process.contextIsolated) {
  throw new Error('CONTEXT_ISOLATION_REQUIRED')
}

contextBridge.exposeInMainWorld('api', api)
contextBridge.exposeInMainWorld(
  'electron',
  electronCompatibility
)
