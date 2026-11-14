// src/main/theme.ts

import { app, BrowserWindow, nativeTheme } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { registerProtectedIpcHandler } from './security/ipc-guard'

type ThemeMode = 'light' | 'dark' | 'system'
type ResolvedTheme = 'light' | 'dark'

interface ThemeState {
  mode: ThemeMode
  resolved: ResolvedTheme
}

function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system'
}

function getSettingsPath(): string {
  return join(app.getPath('userData'), 'settings', 'appearance.json')
}

function loadTheme(): ThemeMode {
  const path = getSettingsPath()

  if (!existsSync(path)) {
    return 'system'
  }

  try {
    const value: unknown = JSON.parse(readFileSync(path, 'utf8'))

    if (
      typeof value === 'object' &&
      value !== null &&
      'mode' in value &&
      isThemeMode(value.mode)
    ) {
      return value.mode
    }
  } catch (error: unknown) {
    console.error('[MetaBase] Theme loading failed:', error)
  }

  return 'system'
}

function saveTheme(mode: ThemeMode): void {
  const path = getSettingsPath()

  mkdirSync(dirname(path), {
    recursive: true
  })

  writeFileSync(
    path,
    JSON.stringify({ mode }),
    { encoding: 'utf8', flag: 'w' }
  )
}

function getThemeState(): ThemeState {
  return {
    mode: nativeTheme.themeSource,
    resolved: nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
  }
}

function broadcastTheme(): void {
  const state = getThemeState()

  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send('metabase:theme:updated', state)
    }
  }
}

export function registerThemeHandlers(): void {
  nativeTheme.themeSource = loadTheme()

  registerProtectedIpcHandler(
    'metabase:theme:get',
    (_event, ...args: unknown[]): ThemeState => {
      if (args.length !== 0) {
        throw new Error('INVALID_THEME_REQUEST')
      }

      return getThemeState()
    }
  )

  registerProtectedIpcHandler(
    'metabase:theme:set',
    (_event, ...args: unknown[]): ThemeState => {
      if (args.length !== 1 || !isThemeMode(args[0])) {
        throw new Error('INVALID_THEME_MODE')
      }

      const mode = args[0]

      saveTheme(mode)
      nativeTheme.themeSource = mode
      broadcastTheme()

      return getThemeState()
    }
  )

  nativeTheme.on('updated', broadcastTheme)
}