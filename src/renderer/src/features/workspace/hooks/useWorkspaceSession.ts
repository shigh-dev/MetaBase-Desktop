
 // src/renderer/src/features/workspace/hooks/useWorkspaceSession.ts

 import { useCallback, useEffect, useRef, useState } from 'react'
 import { useNavigate } from 'react-router'

 import {
   AUTH_METHODS
 } from '../../../../../shared/contracts/auth'
 import type {
   AuthLoginResult,
   AuthStatus
 } from '../../../../../shared/contracts/auth'
 import {
   LICENSE_METHODS
 } from '../../../../../shared/contracts/license'
 import type {
   LicenseStatusResult
 } from '../../../../../shared/contracts/license'

 import { ensureAuthTranslations } from '../../auth/routes'

 export type WorkspacePageState = 'checking' | 'ready' | 'blocked'
 export type WorkspaceSessionError = 'action' | 'settings'
 export type WorkspaceAction = 'lock' | 'logout'

 export interface WorkspaceSessionSnapshot {
   auth: AuthLoginResult
   license: LicenseStatusResult
 }

 interface WorkspaceSessionResult {
   pageState: WorkspacePageState
   snapshot: WorkspaceSessionSnapshot | null
   busy: boolean
   error: WorkspaceSessionError | null
   inspect: (silent?: boolean) => Promise<void>
   performAction: (action: WorkspaceAction) => Promise<void>
   reportSettingsError: () => void
 }

 export function useWorkspaceSession(): WorkspaceSessionResult {
   const navigate = useNavigate()

   const [pageState, setPageState] =
     useState<WorkspacePageState>('checking')

   const [snapshot, setSnapshot] =
     useState<WorkspaceSessionSnapshot | null>(null)

   const [busy, setBusy] = useState(false)
   const [error, setError] =
     useState<WorkspaceSessionError | null>(null)

   const verificationVersion = useRef(0)
   const actionInProgress = useRef(false)

   const inspect = useCallback(
     async (silent = false): Promise<void> => {
       if (actionInProgress.current) return

       const version = ++verificationVersion.current

       const isCurrent = (): boolean =>
         version === verificationVersion.current

       if (!silent) {
         setPageState('checking')
         setError(null)
       }

       try {
         const license =
           await window.api.rpc.invoke<LicenseStatusResult>(
             LICENSE_METHODS.STATUS,
             null
           )

         if (!isCurrent()) return

         if (license.state !== 'ACTIVE') {
           setSnapshot(null)

           if (
             license.state === 'REQUIRED' ||
             license.state === 'EXPIRED' ||
             license.state === 'INVALID' ||
             license.state === 'REVOKED'
           ) {
             navigate('/license', { replace: true })
           } else {
             setPageState('blocked')
           }

           return
         }

         const auth = await window.api.rpc.invoke<AuthStatus>(
           AUTH_METHODS.STATUS,
           null
         )

         if (!isCurrent()) return

         if (auth.state === 'ANONYMOUS') {
           setSnapshot(null)
           navigate('/login', { replace: true })
           return
         }

         if (auth.state === 'LOCKED') {
           setSnapshot(null)
           navigate('/lock', { replace: true })
           return
         }

         if (
           auth.state !== 'AUTHENTICATED' ||
           auth.identity.mustChangePassword
         ) {
           setSnapshot(null)
           navigate('/login', { replace: true })
           return
         }

         setSnapshot({ auth, license })
         setPageState('ready')
       } catch {
         if (!isCurrent()) return

         setSnapshot(null)
         setPageState('blocked')
       }
     },
     [navigate]
   )

   useEffect(() => {
     ensureAuthTranslations()

     void inspect()

     // Focus and visibility often arrive together. Coalesce only these automatic events.
     let focusTimer: number | undefined
     const onFocus = (): void => {
       if (focusTimer !== undefined) return
       focusTimer = window.setTimeout(() => {
         focusTimer = undefined
         void inspect(true)
       }, 50)
     }

     const onVisibilityChange = (): void => {
       if (document.visibilityState === 'visible') onFocus()
     }

     const interval = window.setInterval(() => {
       void inspect(true)
     }, 60_000)

     window.addEventListener('focus', onFocus)

     document.addEventListener(
       'visibilitychange',
       onVisibilityChange
     )

     return () => {
       verificationVersion.current += 1

       if (focusTimer !== undefined) window.clearTimeout(focusTimer)
       window.clearInterval(interval)
       window.removeEventListener('focus', onFocus)

       document.removeEventListener(
         'visibilitychange',
         onVisibilityChange
       )
     }
   }, [inspect])

   async function performAction(
     action: WorkspaceAction
   ): Promise<void> {
     if (
       actionInProgress.current ||
       pageState !== 'ready'
     ) {
       return
     }

     actionInProgress.current = true
     verificationVersion.current += 1

     setBusy(true)
     setError(null)

     let failed = false

     try {
       if (action === 'lock') {
         const response =
           await window.api.rpc.invoke<AuthStatus>(
             AUTH_METHODS.LOCK,
             null
           )

         if (response.state !== 'LOCKED') {
           throw new Error('LOCK_FAILED')
         }

         setSnapshot(null)
         navigate('/lock', { replace: true })
       } else {
         const response = await window.api.rpc.invoke<{
           state: 'ANONYMOUS'
         }>(
           AUTH_METHODS.LOGOUT,
           null
         )

         if (response.state !== 'ANONYMOUS') {
           throw new Error('LOGOUT_FAILED')
         }

         setSnapshot(null)
         navigate('/login', { replace: true })
       }
     } catch {
       failed = true
       setError('action')
     } finally {
       actionInProgress.current = false
       setBusy(false)
     }

     if (failed) {
       await inspect(true)
     }
   }

   const reportSettingsError = useCallback((): void => {
     setError('settings')
   }, [])

   return {
     pageState,
     snapshot,
     busy,
     error,
     inspect,
     performAction,
     reportSettingsError
   }
 }
