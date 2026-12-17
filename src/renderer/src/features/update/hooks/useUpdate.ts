// src/renderer/src/features/update/hooks/useUpdate.ts
import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { errors, methods, type UpdateState } from '../../../../../shared/contracts/update/update'
import fa from '../../../i18n/update/fa'
import en from '../../../i18n/update/en'
import ps from '../../../i18n/update/ps'

const listeners = new Set<() => void>()
let data: UpdateState | null = null, issue = '', epoch = 0, revision = 0
let running = false, actionPending = false, queued: string | undefined
let poll: number | undefined, auto: number | undefined
const active = () => !!data && ['checking', 'downloading', 'verifying', 'installing'].includes(data.phase)
function emit() { revision++; listeners.forEach(fn => fn()) }
function schedule() {
  window.clearTimeout(poll)
  if (listeners.size && (active() || (!data && issue !== 'UPDATE_UNAVAILABLE'))) {
    poll = window.setTimeout(() => void run(methods.status), data?.phase === 'downloading' ? 850 : 1500)
  }
}
async function run(method: string) {
  if (!listeners.size) return
  if (running) {
    // A background status poll must never silently consume an explicit action.
    if (method !== methods.status && !actionPending) {
      queued = method
      actionPending = true
      emit()
    }
    return
  }
  const id = epoch
  running = true
  actionPending = method !== methods.status
  if (actionPending) issue = ''
  emit()
  try {
    const result = await window.api.rpc.invoke<UpdateState>(method, null)
    if (id === epoch) { data = result; issue = '' }
  } catch (e) {
    if (id === epoch) {
      const code = e instanceof Error ? e.message : ''
      if (code === 'ACCESS_DENIED' || code === 'AUTH_REQUIRED' || code === 'UPDATE_UNAVAILABLE') {
        data = null; issue = 'UPDATE_UNAVAILABLE'; queued = undefined
      } else if (code === 'BUSY' || code === 'UPDATE_BUSY') {
        if (method !== methods.status) issue = 'UPDATE_BUSY'
      } else {
        issue = errors.find(value => value === code) ?? 'UPDATE_INTERNAL'
      }
    }
  } finally {
    if (id === epoch) {
      running = false
      actionPending = false
      const next = queued
      queued = undefined
      if (next && listeners.size) { void run(next) }
      else { emit(); schedule() }
    }
  }
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  if (listeners.size === 1) {
    void run(methods.status)
    const tick = () => {
      if (!running && data && ['idle', 'current', 'error', 'available'].includes(data.phase))
        void run(methods.check)
      auto = window.setTimeout(tick, 4 * 60 * 60 * 1000)
    }
    auto = window.setTimeout(tick, 8000)
  }
  return () => {
    listeners.delete(listener)
    if (!listeners.size) {
      epoch++; running = false; actionPending = false; queued = undefined
      data = null; issue = ''
      window.clearTimeout(auto); window.clearTimeout(poll)
    }
  }
}
const read = () => revision
export function useUpdate() {
  const {i18n} = useTranslation()
  const language = i18n.language.split('-')[0]
  const t = language === 'en' ? en : language === 'ps' ? ps : fa
  useSyncExternalStore(subscribe, read)
  return { state: data, error: issue, busy: actionPending, t, run, methods }
}
