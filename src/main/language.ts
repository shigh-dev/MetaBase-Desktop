// src/main/language.ts

import { app, BrowserWindow } from 'electron'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { registerProtectedIpcHandler } from './security/ipc-guard'

export type Language = 'fa' | 'ps' | 'en'

let currentLanguage: Language = 'fa'

function isLanguage(value: unknown): value is Language {
  return value === 'fa' || value === 'ps' || value === 'en'
}

function getLanguagePath(): string {
  return join(app.getPath('userData'), 'settings', 'language.json')
}

function loadLanguage(): Language {
  try {
    const value: unknown = JSON.parse(
      readFileSync(getLanguagePath(), 'utf8')
    )

    if (
      typeof value === 'object' &&
      value !== null &&
      'language' in value &&
      isLanguage(value.language)
    ) {
      return value.language
    }
  } catch (error: unknown) {
    if (
      typeof error !== 'object' ||
      error === null ||
      !('code' in error) ||
      error.code !== 'ENOENT'
    ) {
      console.error('[MetaBase] Language loading failed:', error)
    }
  }

  return 'fa'
}

function saveLanguage(language: Language): void {
  const path = getLanguagePath()

  mkdirSync(dirname(path), {
    recursive: true
  })

  writeFileSync(
    path,
    JSON.stringify({ language }),
    { encoding: 'utf8', flag: 'w' }
  )
}

function broadcastLanguage(): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send(
        'metabase:language:updated',
        currentLanguage
      )
    }
  }
}

export function registerLanguageHandlers(): void {
  currentLanguage = loadLanguage()

  registerProtectedIpcHandler(
    'metabase:language:get',
    (_event, ...args: unknown[]): Language => {
      if (args.length !== 0) {
        throw new Error('INVALID_LANGUAGE_REQUEST')
      }

      return currentLanguage
    }
  )

  registerProtectedIpcHandler(
    'metabase:language:set',
    (_event, ...args: unknown[]): Language => {
      if (args.length !== 1 || !isLanguage(args[0])) {
        throw new Error('INVALID_LANGUAGE')
      }

      const language = args[0]

      saveLanguage(language)
      currentLanguage = language
      broadcastLanguage()

      return currentLanguage
    }
  )
}