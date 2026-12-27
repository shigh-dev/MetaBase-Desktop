// src/main/index.ts

/// <reference types="vite/client" />

import {
  app,
  BrowserWindow,
  ipcMain,
  nativeTheme,
  session,
  protocol
} from 'electron'
import { join } from 'node:path'
import {
  electronApp,
  optimizer,
  is
} from '@electron-toolkit/utils'

import {maintenance,beginQuit} from './platform/lifecycle/maintenance.gate'
import {installerExiting} from './modules/update/update.install'
import { completeFactoryResetAtStartup } from './modules/factory-reset/factory-reset.service'
import { finishPendingLocalRecovery } from './modules/backup/recovery/recovery.local-journal'
import { finishPendingFreshRecovery } from './modules/backup/recovery/recovery.journal'
import { backupRuntime } from './modules/backup/backup.runtime'
import { connectRuntime } from './modules/connect/connect.runtime'
import { onRecoveryPending } from './modules/backup/recovery/recovery.gate'
import { cleanupInspectionWorkspaces } from './modules/backup/recovery/recovery.inspection'
import { disconnectDatabase } from './database/client'
import {
  assertTrustedIpcSender,
  registerTrustedIpcWindow
} from './security/ipc-guard'
import {
  registerBootstrapIpcHandlers
} from './modules/bootstrap/bootstrap.ipc'
import {
  RpcRouter
} from './platform/ipc/rpc-router'
import type {
  RpcAuthorizers
} from './platform/ipc/rpc-router'
import {
  registerBackendModules
} from './platform/modules/registry'
import { registerThemeHandlers } from './theme'
import { registerLanguageHandlers } from './language'

import { registerPrintingTransport, clearPrintArtifacts } from './modules/printing/printing.transport'
import { registerDesignStudioTransport, clearStudioStorage } from './modules/design-studio/design-studio.transport'
import { AUTH_METHODS } from '../shared/contracts/auth'

import icon from '../../resources/icon.png?asset'

protocol.registerSchemesAsPrivileged([{scheme:'metabase-print',privileges:{standard:true,secure:true,supportFetchAPI:true}}])

const hasInstanceLock = app.requestSingleInstanceLock()
if (!hasInstanceLock) app.exit(0)

let primaryWindow: BrowserWindow | null = null
let databaseDisconnecting = false
let databaseDisconnected = false
const sessionBySender = new Map<number,string>()
function clearDocumentState(senderId?:number):void {
  clearPrintArtifacts(senderId)
  clearStudioStorage(senderId)
  if(senderId===undefined)sessionBySender.clear();else sessionBySender.delete(senderId)
}

function createAuthorizers(): RpcAuthorizers {
  const discovered = import.meta.glob<RpcAuthorizers>(
    './modules/*/*.authorization.ts',
    {
      eager: true,
      import: 'default'
    }
  )

  let verifySetup: RpcAuthorizers['verifySetup']
  let verifySession: RpcAuthorizers['verifySession']

  const entries = Object.entries(discovered).sort(
    ([left], [right]) => left.localeCompare(right)
  )

  for (const [path, provider] of entries) {
    const match = path.match(
      /^\.\/modules\/([a-z][a-z0-9-]*)\/([a-z][a-z0-9-]*)\.authorization\.ts$/
    )

    if (
      !match ||
      match[1] !== match[2] ||
      !provider ||
      typeof provider !== 'object'
    ) {
      throw new Error('INVALID_AUTHORIZATION_MODULE')
    }

    if (
      provider.verifySetup !== undefined &&
      typeof provider.verifySetup !== 'function'
    ) {
      throw new Error('INVALID_SETUP_AUTHORIZER')
    }

    if (
      provider.verifySession !== undefined &&
      typeof provider.verifySession !== 'function'
    ) {
      throw new Error('INVALID_SESSION_AUTHORIZER')
    }

    if (
      !provider.verifySetup &&
      !provider.verifySession
    ) {
      throw new Error('EMPTY_AUTHORIZATION_MODULE')
    }

    if (provider.verifySetup) {
      if (verifySetup) {
        throw new Error('DUPLICATE_SETUP_AUTHORIZER')
      }

      verifySetup = provider.verifySetup
    }

    if (provider.verifySession) {
      if (verifySession) {
        throw new Error('DUPLICATE_SESSION_AUTHORIZER')
      }

      verifySession = provider.verifySession
    }
  }

  return {
    verifySetup,
    verifySession: verifySession ? async (event,method,policy) => {
      const principal=await verifySession!(event,method,policy)
      const senderId=event.sender.id
      if(!principal){clearDocumentState(senderId);return null}
      const previous=sessionBySender.get(senderId)
      if(previous!==undefined&&previous!==principal.sessionId)clearDocumentState(senderId)
      if(method===AUTH_METHODS.LOGOUT||method===AUTH_METHODS.LOCK)clearDocumentState(senderId)
      else sessionBySender.set(senderId,principal.sessionId)
      return principal
    } : undefined
  }
}

function registerApplicationModules(): void {
  const router = new RpcRouter(createAuthorizers())

  registerBackendModules(router)
  router.install()
}

function createWindow(): BrowserWindow {
  const mainWindow = new BrowserWindow({
    title: 'MetaBase',
    width: 1120,
    height: 760,
    minWidth: 480,
    minHeight: 520,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: nativeTheme.shouldUseDarkColors
      ? '#0d1422'
      : '#f4f7fb',
    icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      webviewTag: false
    }
  })

  primaryWindow = mainWindow
  mainWindow.once('closed', () => { if (primaryWindow === mainWindow) primaryWindow = null })
  registerTrustedIpcWindow(mainWindow)
  const senderId = mainWindow.webContents.id
  mainWindow.webContents.once('destroyed', () => clearDocumentState(senderId))
  mainWindow.webContents.on('render-process-gone', () => clearDocumentState(senderId))

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow.isDestroyed()) {
      mainWindow.show()
    }
  })

  mainWindow.webContents.setWindowOpenHandler(() => {
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event) => {
    event.preventDefault()
  })

  mainWindow.webContents.on('will-redirect', (event) => {
    event.preventDefault()
  })

  const rendererUrl = process.env['ELECTRON_RENDERER_URL']

  const loading =
    is.dev && rendererUrl
      ? mainWindow.loadURL(rendererUrl)
      : mainWindow.loadFile(
          join(__dirname, '../renderer/index.html')
        )

  void loading.catch((error: unknown) => {
    console.error(
      '[MetaBase] Renderer loading failed:',
      error
    )

    if (!mainWindow.isDestroyed()) {
      mainWindow.close()
    }
  })

  return mainWindow
}

function registerApplicationServices(): void {
  registerThemeHandlers()
  registerLanguageHandlers()
  registerBootstrapIpcHandlers()
  registerApplicationModules()
  registerPrintingTransport()
  registerDesignStudioTransport()
  onRecoveryPending(() => { clearDocumentState(); void connectRuntime.stop().catch(() => console.warn('[MetaBase] Connect stop failed')) })

  ipcMain.on('ping', (event, ...args: unknown[]) => {
    assertTrustedIpcSender(event)

    if (args.length !== 0) {
      return
    }

    console.info('[MetaBase] pong')
  })
}

app.on('before-quit', (event) => {
  if(installerExiting())return
  if(maintenance()){event.preventDefault();return}
  if (databaseDisconnected) {
    return
  }

  event.preventDefault()

  if (databaseDisconnecting) {
    return
  }

  beginQuit()
  databaseDisconnecting = true
  clearDocumentState()

  void connectRuntime.stop()
    .catch(() => console.warn('[MetaBase] Connect stop failed'))
    .then(() => backupRuntime.stop())
    .then(() => disconnectDatabase())
    .catch((error: unknown) => {
      console.error(
        '[MetaBase] Database disconnect failed:',
        error
      )
    })
    .finally(() => {
      databaseDisconnected = true
      app.quit()
    })
})

if (hasInstanceLock) app.whenReady()
  .then(async () => {
    await completeFactoryResetAtStartup()
    await finishPendingLocalRecovery()
    await finishPendingFreshRecovery()
    electronApp.setAppUserModelId('af.metabase.app')

    session.defaultSession.setPermissionRequestHandler(
      (_webContents, _permission, callback) => {
        callback(false)
      }
    )

    session.defaultSession.setPermissionCheckHandler(
      () => false
    )

    app.on('browser-window-created', (_event, window) => {
      optimizer.watchWindowShortcuts(window)
    })

    app.on('web-contents-created', (_event, contents) => {
      contents.on('will-attach-webview', (event) => {
        event.preventDefault()
      })
    })

    app.on('second-instance', () => {
      const window = primaryWindow
      if (window && !window.isDestroyed()) {
        if (window.isMinimized()) window.restore()
        window.show()
        window.focus()
      }
    })

    registerApplicationServices()
    createWindow()
    void backupRuntime.initialize().catch(() => console.warn('[MetaBase] Backup initialization unavailable'))
    void cleanupInspectionWorkspaces().catch(() => console.warn('[MetaBase] Backup inspection cleanup unavailable'))

    app.on('activate', () => {
      if (!primaryWindow || primaryWindow.isDestroyed()) {
        createWindow()
      }
    })
  })
  .catch((error: unknown) => {
    console.error(
      '[MetaBase] Application startup failed:',
      error
    )

    app.quit()
  })

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
