// src/renderer/src/features/workspace/dashboard/hooks/useDashboardData.ts

import { useCallback, useEffect, useRef, useState } from 'react'
import { DASHBOARD_METHODS, isDashboardContextRequest } from '../../../../../../shared/contracts/dashboard/dashboard'
import type { DashboardActivityResult, DashboardAlertsResult, DashboardAnalytics, DashboardBranchAnalytics, DashboardContextRequest, DashboardContextResult, DashboardSnapshot } from '../../../../../../shared/contracts/dashboard/dashboard'
import { useDashboardRealtime } from './useDashboardRealtime'

export type DashboardDataState<T extends DashboardContextResult = DashboardSnapshot> =
  | { readonly status: 'IDLE' | 'LOADING'; readonly data: null; readonly error: null }
  | { readonly status: 'READY' | 'REFRESHING'; readonly data: T; readonly error: null }
  | { readonly status: 'ERROR' | 'DENIED'; readonly data: null; readonly error: string }
  | { readonly status: 'STALE'; readonly data: T; readonly error: string }

const IDLE: DashboardDataState<never> = { status: 'IDLE', data: null, error: null }
const LOADING: DashboardDataState<never> = { status: 'LOADING', data: null, error: null }
const SECURITY_TOPICS = new Set(['*', 'auth', 'permissions', 'license', 'parties'])
const KNOWN_TOPICS = new Set(['sales', 'sales-returns', 'purchasing', 'purchase-returns', 'inventory', 'parties',
  'payments', 'accounting', 'products', 'warehouses', 'catalog', 'settings', 'dashboard.alerts'])
const ANALYTICS_INDEPENDENT_TOPICS = new Set(['inventory', 'warehouses'])

export function dashboardInvalidation(method: string, topics: readonly string[]): 'SECURE' | 'REFRESH' | 'IGNORE' {
  if (topics.some(topic => SECURITY_TOPICS.has(topic))) return 'SECURE'
  if (topics.length === 0) return 'IGNORE'
  if (method !== DASHBOARD_METHODS.ALERTS && topics.every(topic => topic === 'dashboard.alerts')) return 'IGNORE'
  if (topics.some(topic => !KNOWN_TOPICS.has(topic))) return 'SECURE'
  if ((method === DASHBOARD_METHODS.ANALYTICS || method === DASHBOARD_METHODS.BRANCH_ANALYTICS) && topics.every(topic => ANALYTICS_INDEPENDENT_TOPICS.has(topic))) return 'IGNORE'
  return 'REFRESH'
}
const ACCESS_ERRORS = new Set(['ACCESS_DENIED', 'AUTH_REQUIRED', 'SETUP_REQUIRED', 'SESSION_EXPIRED', 'LICENSE_REQUIRED'])

function nextLocalDay(snapshot: DashboardContextResult): number | null {
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: snapshot.period.timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit' })
  const now = Date.now()
  const date = formatter.format(now)
  let low = now
  let high = now + 36 * 60 * 60 * 1000
  if (formatter.format(high) === date) return null
  while (high - low > 1000) {
    const middle = Math.floor((low + high) / 2)
    if (formatter.format(middle) === date) low = middle
    else high = middle
  }
  return high + 1000
}

export function nextDashboardRefresh(snapshot: DashboardContextResult): number | null {
  const dayBoundary = nextLocalDay(snapshot)
  const nextExpiry = 'nextRefreshAtUtc' in snapshot && typeof snapshot.nextRefreshAtUtc === 'string'
    ? Date.parse(snapshot.nextRefreshAtUtc) : NaN
  const asOf = Date.parse(snapshot.asOfUtc)
  if (!Number.isFinite(nextExpiry) || !Number.isFinite(asOf) || nextExpiry <= asOf) return dayBoundary
  return dayBoundary === null ? nextExpiry : Math.min(dayBoundary, nextExpiry)
}

interface DashboardJob {
  readonly priority: number
  readonly execute: () => Promise<void>
}

const pendingJobs = new Set<DashboardJob>()
let executing = false
let drainScheduled = false

function drainDashboardJobs(): void {
  if (executing || drainScheduled || pendingJobs.size === 0) return
  drainScheduled = true
  queueMicrotask(() => {
    drainScheduled = false
    if (executing) return
    // Select the first highest-priority job without copying or sorting the entire queue.
    let job: DashboardJob | undefined
    for (const candidate of pendingJobs) {
      if (!job || candidate.priority < job.priority) job = candidate
    }
    if (!job) return
    pendingJobs.delete(job)
    executing = true
    void job.execute().catch(() => {
      console.error('[MetaBase] Dashboard request coordinator failed')
    }).finally(() => {
      executing = false
      drainDashboardJobs()
    })
  })
}

function enqueueDashboardJob(method: string, execute: () => Promise<void>): () => void {
  const priority = method === DASHBOARD_METHODS.SNAPSHOT ? 0
    : method === DASHBOARD_METHODS.ACTIVITY ? 1
      : method === DASHBOARD_METHODS.ALERTS ? 2 : 3
  const job = { priority, execute }
  pendingJobs.add(job)
  drainDashboardJobs()
  return () => { pendingJobs.delete(job) }
}

function useDashboardResource<T extends DashboardContextResult>(method: string, request: DashboardContextRequest | null, sessionKey: string | null, enabled: boolean): {
  readonly state: DashboardDataState<T>; readonly refresh: () => void
} {
  const key = enabled && sessionKey && request && isDashboardContextRequest(request) ? JSON.stringify([sessionKey, request]) : null
  const [entry, setEntry] = useState<{ key: string; state: DashboardDataState<T> } | null>(null)
  const refreshRef = useRef<((secure?: boolean, invalidated?: boolean) => void) | null>(null)
  const refresh = useCallback(() => { refreshRef.current?.() }, [])
  const invalidate = useCallback((topics: readonly string[]) => {
    const action = dashboardInvalidation(method, topics)
    if (action !== 'IGNORE') refreshRef.current?.(action === 'SECURE', true)
  }, [method])
  useDashboardRealtime(invalidate, key !== null)
  useEffect(() => {
    if (!key) { setEntry(null); return }
    const [, payload] = JSON.parse(key) as [string, DashboardContextRequest]
    let active = true
    let running = false
    let dispatched = false
    let queued = false
    let latest: T | null = null
    let boundary: ReturnType<typeof setTimeout> | undefined
    let cancelPending: (() => void) | undefined
    const publish = (state: DashboardDataState<T>): void => { if (active) setEntry({ key, state }) }
    const clearBoundary = (): void => {
      if (boundary !== undefined) clearTimeout(boundary)
      boundary = undefined
    }
    const schedule = (snapshot: T): void => {
      clearBoundary()
      const next = nextDashboardRefresh(snapshot)
      if (next !== null) boundary = setTimeout(() => run(false, true), Math.max(1, Math.min(2_147_483_647, next - Date.now())))
    }
    const run = (secure = false, invalidated = false): void => {
      if (!active) return
      if (secure) {
        latest = null
        clearBoundary()
        publish(LOADING)
      }
      if (running) {
        if (invalidated && dispatched) queued = true
        return
      }
      if (document.hidden) return
      running = true
      clearBoundary()
      publish(latest ? { status: 'REFRESHING', data: latest, error: null } : LOADING)
      cancelPending = enqueueDashboardJob(method, async () => {
        cancelPending = undefined
        if (!active || document.hidden) { running = false; return }
        dispatched = true
        try {
          const data = await window.api.rpc.invoke<T>(method, payload)
          if (!active) return
          if (data.legalEntityId !== payload.legalEntityId || data.branchId !== payload.branchId || data.period.kind !== payload.period.kind || (payload.period.kind === 'CUSTOM' && (data.period.fromDate !== payload.period.fromDate || data.period.toDate !== payload.period.toDate))) {
            throw new Error('INVALID_RPC_RESPONSE')
          }
          if (queued) return
          latest = data
          schedule(data)
          publish({ status: 'READY', data, error: null })
        } catch (error: unknown) {
          if (!active) return
          const code = error instanceof Error ? error.message : 'UNAVAILABLE'
          if (queued && !ACCESS_ERRORS.has(code)) return
          latest = null
          clearBoundary()
          if (ACCESS_ERRORS.has(code)) {
            queued = false
            publish({ status: 'DENIED', data: null, error: code })
          } else {
            publish({ status: 'ERROR', data: null, error: code })
          }
        } finally {
          running = false
          dispatched = false
          if (active && queued) { queued = false; run() }
        }
      })
    }
    refreshRef.current = run
    run()
    return () => {
      active = false
      queued = false
      latest = null
      cancelPending?.()
      clearBoundary()
      if (refreshRef.current === run) refreshRef.current = null
    }
  }, [key, method])
  return { state: key === null ? IDLE : entry?.key === key ? entry.state : LOADING, refresh }
}

export function useDashboardData(request: DashboardContextRequest | null, sessionKey: string | null, enabled = true) {
  return useDashboardResource<DashboardSnapshot>(DASHBOARD_METHODS.SNAPSHOT, request, sessionKey, enabled)
}

export function useDashboardAnalytics(request: DashboardContextRequest | null, sessionKey: string | null, enabled = true) {
  return useDashboardResource<DashboardAnalytics>(DASHBOARD_METHODS.ANALYTICS, request, sessionKey, enabled)
}

export function useDashboardAlerts(request: DashboardContextRequest | null, sessionKey: string | null, enabled = true) {
  return useDashboardResource<DashboardAlertsResult>(DASHBOARD_METHODS.ALERTS, request, sessionKey, enabled)
}

export function useDashboardActivity(request: DashboardContextRequest | null, sessionKey: string | null, enabled = true) {
  return useDashboardResource<DashboardActivityResult>(DASHBOARD_METHODS.ACTIVITY, request, sessionKey, enabled)
}

export function useDashboardBranchAnalytics(request: DashboardContextRequest | null, sessionKey: string | null, enabled = true) {
  return useDashboardResource<DashboardBranchAnalytics>(DASHBOARD_METHODS.BRANCH_ANALYTICS, request, sessionKey, enabled)
}
