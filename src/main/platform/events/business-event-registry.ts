// src/main/platform/events/business-event-registry.ts

import { BUSINESS_EVENT_MAX_TOPICS, isBusinessTopic } from '../../../shared/contracts/business-events/business-events'
import { isRpcMethod } from '../../../shared/contracts/rpc'

export interface BusinessEventRule {
  readonly method: string
  readonly topics: readonly string[]
  readonly didCommit: (result: unknown, payload: unknown) => boolean
}

export interface BusinessEventManifest {
  readonly id: string
  readonly rules: readonly BusinessEventRule[]
}

export interface BusinessEventRegistry {
  topicsAfterCommit: (method: string, result: unknown, payload?: unknown) => readonly string[]
}

export function createBusinessEventRegistry(
  files: Readonly<Record<string, unknown>>,
  isSessionOperation: (method: string) => boolean
): BusinessEventRegistry {
  const rules = new Map<string, BusinessEventRule>()
  const ids = new Set<string>()

  for (const [path, raw] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
    if (typeof raw !== 'object' || raw === null) throw new Error(`INVALID_BUSINESS_EVENT_MANIFEST:${path}`)
    const manifest = raw as BusinessEventManifest
    const id = manifest.id
    if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{1,39}$/.test(id) ||
        path !== `../../modules/${id}/${id}.events.ts` || ids.has(id) ||
        !Array.isArray(manifest.rules) || manifest.rules.length === 0) {
      throw new Error(`INVALID_BUSINESS_EVENT_MANIFEST:${path}`)
    }
    ids.add(id)

    for (const rule of manifest.rules) {
      if (!rule || !isRpcMethod(rule.method) || !rule.method.startsWith(`${id}.`) ||
          !isSessionOperation(rule.method) || rules.has(rule.method) ||
          !Array.isArray(rule.topics) || rule.topics.length === 0 ||
          rule.topics.length > BUSINESS_EVENT_MAX_TOPICS || !Array.from(rule.topics).every(isBusinessTopic) ||
          new Set(rule.topics).size !== rule.topics.length || typeof rule.didCommit !== 'function') {
        throw new Error(`INVALID_BUSINESS_EVENT_RULE:${path}`)
      }
      rules.set(rule.method, Object.freeze({
        method: rule.method,
        topics: Object.freeze([...rule.topics]),
        didCommit: rule.didCommit
      }))
    }
  }

  return Object.freeze({
    topicsAfterCommit(method: string, result: unknown, payload?: unknown): readonly string[] {
      const rule = rules.get(method)
      if (!rule) return []
      try {
        return rule.didCommit(result, payload) === true ? rule.topics : []
      } catch {
        console.error('[MetaBase] Business event predicate failed')
        return []
      }
    }
  })
}

export function discoverBusinessEventRegistry(
  isSessionOperation: (method: string) => boolean
): BusinessEventRegistry {
  const files = import.meta.glob<BusinessEventManifest>(
    '../../modules/*/*.events.ts',
    { eager: true, import: 'default' }
  )
  return createBusinessEventRegistry(files, isSessionOperation)
}
