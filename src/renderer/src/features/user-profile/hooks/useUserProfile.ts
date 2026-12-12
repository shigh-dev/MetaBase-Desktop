import { useCallback, useEffect, useRef, useState } from 'react'
import { USER_PROFILE_METHODS as METHODS, type UserProfileRecord, type UserProfileUpdateRequest } from '../../../../../shared/contracts/user-profile/user-profile'
import type { ProfileImageKind, ProfileImageLanguage, ProfileImageMutationResult } from '../../../../../shared/contracts/user-profile/user-profile-media'

type ErrorKey = 'loadError' | 'saveError' | 'conflict' | 'authError' | 'rateError' | 'imageError' | 'invalid'
function errorKey(error: unknown,fallback: ErrorKey): ErrorKey {
  const code = error instanceof Error ? error.message : ''
  if (code === 'CONFLICT') return 'conflict'
  if (code === 'AUTH_REQUIRED' || code === 'ACCESS_DENIED') return 'authError'
  if (code === 'RATE_LIMITED') return 'rateError'
  if (code === 'INVALID_PAYLOAD') return 'invalid'
  return fallback
}
export function useUserProfile(userId: string) {
  const [profile,setProfile] = useState<UserProfileRecord | null>(null)
  const [loading,setLoading] = useState(true)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState<ErrorKey | null>(null)
  const generation = useRef(0)
  const mutation = useRef(false)
  const read = useCallback(async (id: string): Promise<UserProfileRecord> => {
    const value = await window.api.rpc.invoke<UserProfileRecord>(METHODS.GET,null)
    if (!value || value.userId !== id) throw new Error('INVALID_PROFILE')
    return value
  },[])
  const reload = useCallback(async (): Promise<void> => {
    if (mutation.current) return
    const version = ++generation.current
    setLoading(true); setError(null)
    try { const result = await read(userId); if (generation.current === version) setProfile(result) }
    catch (cause) { if (generation.current === version) { setProfile(null); setError(errorKey(cause,'loadError')) } }
    finally { if (generation.current === version) setLoading(false) }
  },[read,userId])
  useEffect(() => { void reload(); return () => {generation.current++} },[reload])
  const run = useCallback(async (work: () => Promise<UserProfileRecord | null>, fallback: ErrorKey): Promise<boolean> => {
    if (mutation.current) return false
    mutation.current = true
    const version = ++generation.current
    setBusy(true);setError(null)
    try {
      const next = await work()
      if (generation.current !== version) return false
      if (next) { if (next.userId !== userId) throw new Error('INVALID_PROFILE'); setProfile(next) }
      return true
    } catch (cause) {
      if (generation.current === version) setError(errorKey(cause,fallback))
      return false
    } finally {
      mutation.current = false
      if (generation.current === version) setBusy(false)
    }
  },[userId])
  const update = useCallback((request: UserProfileUpdateRequest): Promise<boolean> => run(() => window.api.rpc.invoke<UserProfileRecord>(METHODS.UPDATE,request),'saveError'),[run])
  const media = useCallback((kind: ProfileImageKind,operation: 'import' | 'remove',language: ProfileImageLanguage,profileVersion: number): Promise<boolean> => run(async () => {
    const result = await window.api.rpc.invoke<ProfileImageMutationResult>(operation === 'import' ? METHODS.MEDIA_IMPORT : METHODS.MEDIA_REMOVE,
      operation === 'import' ? {kind,profileVersion,language} : {kind,profileVersion})
    return result.cancelled ? null : read(userId)
  },'imageError'),[run,read,userId])
  return {profile:profile?.userId === userId ? profile : null,loading,busy,error,reload,update,media}
}
