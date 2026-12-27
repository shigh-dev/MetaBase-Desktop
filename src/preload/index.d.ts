// src/preload/index.d.ts

import type {
  BootstrapStatus
} from '../shared/contracts/bootstrap'
import type { StudioBinaryRequest } from '../shared/contracts/design-studio/design-studio'
import type { BusinessEventsAPI } from '../shared/contracts/business-events/business-events'

export type ThemeMode = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'
export type Language = 'fa' | 'ps' | 'en'

export interface ThemeState {
  mode: ThemeMode
  resolved: ResolvedTheme
}

export interface MetaBaseAPI {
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

export interface ElectronCompatibilityAPI {
  ipcRenderer: {
    send: (channel: 'ping') => void
  }

  process: {
    versions: {
      electron: string
      chrome: string
      node: string
    }
  }
}

declare global {
  interface Window {
    api: MetaBaseAPI
    electron: ElectronCompatibilityAPI
  }
}

export {}
