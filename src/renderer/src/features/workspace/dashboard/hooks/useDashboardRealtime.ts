// src/renderer/src/features/workspace/dashboard/hooks/useDashboardRealtime.ts

import { useEffect, useRef } from 'react'
import { ALL_BUSINESS_TOPICS } from '../../../../../../shared/contracts/business-events/business-events'

export type DashboardInvalidationHandler = (topics: readonly string[]) => void

const subscribers = new Set<DashboardInvalidationHandler>()
const securityTopics = new Set([ALL_BUSINESS_TOPICS, 'auth', 'permissions', 'license', 'parties'])
let stop: (() => void) | null = null

function notify(topics: readonly string[]): void {
  for (const subscriber of [...subscribers]) {
    try { subscriber(topics) } catch { console.error('[MetaBase] Dashboard event subscriber failed') }
  }
}

function start(): () => void {
  let active = true
  const isFocused = (): boolean => !document.hidden && document.hasFocus()
  let focused = isFocused()
  let visible = !document.hidden
  const unsubscribe = window.api?.businessEvents?.subscribe(event => {
    if (!active) return
    if (!document.hidden || event.topics.some(topic => securityTopics.has(topic))) notify(event.topics)
  })
  const recover = (): void => {
    const next = isFocused()
    const nextVisible = !document.hidden
    const regained = nextVisible && (!visible || (next && !focused))
    visible = nextVisible
    focused = next
    if (active && regained) notify([ALL_BUSINESS_TOPICS])
  }
  document.addEventListener('visibilitychange', recover)
  window.addEventListener('focus', recover)
  window.addEventListener('blur', recover)
  return () => {
    active = false
    unsubscribe?.()
    document.removeEventListener('visibilitychange', recover)
    window.removeEventListener('focus', recover)
    window.removeEventListener('blur', recover)
  }
}

function subscribe(handler: DashboardInvalidationHandler): () => void {
  subscribers.add(handler)
  if (subscribers.size === 1) stop = start()
  return () => {
    subscribers.delete(handler)
    if (subscribers.size === 0) {
      stop?.()
      stop = null
    }
  }
}

export function useDashboardRealtime(onInvalidate: DashboardInvalidationHandler, enabled = true): void {
  const callbackRef = useRef(onInvalidate)
  useEffect(() => { callbackRef.current = onInvalidate }, [onInvalidate])
  useEffect(() => {
    if (!enabled) return
    return subscribe(topics => callbackRef.current(topics))
  }, [enabled])
}
