
 // src/renderer/src/features/workspace/hooks/useWorkspaceContext.ts

 import {
   useCallback,
   useEffect,
   useRef,
   useState
 } from 'react'

 import type {
   AuthIdentity
 } from '../../../../../shared/contracts/auth'

 import {
   WORKSPACE_METHODS
 } from '../../../../../shared/contracts/workspace'

 import type {
   WorkspaceContextResult
 } from '../../../../../shared/contracts/workspace'

 export type WorkspaceContextState =
   | 'idle'
   | 'checking'
   | 'ready'
   | 'blocked'

 export interface UseWorkspaceContextResult {
   state: WorkspaceContextState
   context: WorkspaceContextResult | null
   refresh: (silent?: boolean) => Promise<void>
 }

 type WorkspaceIdentity = Pick<
   AuthIdentity,
   'userId' | 'tenantId' | 'deviceId'
 >

 export function useWorkspaceContext(
   identity: WorkspaceIdentity | null
 ): UseWorkspaceContextResult {
   const userId = identity?.userId ?? null
   const tenantId = identity?.tenantId ?? null
   const deviceId = identity?.deviceId ?? null

   const [state, setState] =
     useState<WorkspaceContextState>('idle')

   const [context, setContext] =
     useState<WorkspaceContextResult | null>(null)

   const requestVersion = useRef(0)

   const refresh = useCallback(
     async (silent = false): Promise<void> => {
       if (!userId || !tenantId || !deviceId) {
         return
       }

       const version = ++requestVersion.current

       if (!silent) {
         setState('checking')
       }

       try {
         const result =
           await window.api.rpc.invoke<WorkspaceContextResult>(
             WORKSPACE_METHODS.CONTEXT,
             null
           )

         if (version !== requestVersion.current) {
           return
         }

         if (
           !result ||
           result.user?.id !== userId ||
           result.tenant?.id !== tenantId ||
           result.device?.id !== deviceId ||
           !Array.isArray(result.legalEntities) ||
           !Array.isArray(result.branches) ||
           !Array.isArray(result.roles) ||
           !Array.isArray(result.permissions)
         ) {
           throw new Error('INVALID_WORKSPACE_CONTEXT')
         }

         setContext(result)
         setState('ready')
       } catch {
         if (version !== requestVersion.current) {
           return
         }

         setContext(null)
         setState('blocked')
       }
     },
     [userId, tenantId, deviceId]
   )

   useEffect(() => {
     if (!userId || !tenantId || !deviceId) {
       requestVersion.current += 1
       setContext(null)
       setState('idle')
       return
     }

     void refresh()

     // Focus and visibility often arrive together. Coalesce only these automatic events.
     let focusTimer: number | undefined
     const onFocus = (): void => {
       if (focusTimer !== undefined) return
       focusTimer = window.setTimeout(() => {
         focusTimer = undefined
         void refresh(true)
       }, 50)
     }

     const onVisibilityChange = (): void => {
       if (document.visibilityState === 'visible') onFocus()
     }

     const interval = window.setInterval(() => {
       void refresh(true)
     }, 60_000)

     window.addEventListener('focus', onFocus)

     document.addEventListener(
       'visibilitychange',
       onVisibilityChange
     )

     return () => {
       requestVersion.current += 1

       if (focusTimer !== undefined) window.clearTimeout(focusTimer)
       window.clearInterval(interval)
       window.removeEventListener('focus', onFocus)

       document.removeEventListener(
         'visibilitychange',
         onVisibilityChange
       )
     }
   }, [userId, tenantId, deviceId, refresh])

   const currentContext =
     context &&
     context.user.id === userId &&
     context.tenant.id === tenantId &&
     context.device.id === deviceId
       ? context
       : null

   const currentState =
     !userId || !tenantId || !deviceId
       ? 'idle'
       : state === 'ready' && !currentContext
         ? 'checking'
         : state

   return {
     state: currentState,
     context: currentContext,
     refresh
   }
 }
