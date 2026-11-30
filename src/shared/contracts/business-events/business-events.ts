// src/shared/contracts/business-events/business-events.ts

export const BUSINESS_EVENT_CHANNEL = 'metabase:business:invalidated' as const
export const BUSINESS_EVENT_VERSION = 1 as const
export const BUSINESS_EVENT_MAX_TOPICS = 64
export const ALL_BUSINESS_TOPICS = '*' as const

export interface BusinessInvalidation {
  readonly version: typeof BUSINESS_EVENT_VERSION
  readonly topics: readonly string[]
}

export type BusinessEventSubscriber = (event: BusinessInvalidation) => void

export interface BusinessEventsAPI {
  subscribe: (callback: BusinessEventSubscriber) => () => void
}

export function isBusinessTopic(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 80 &&
    /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*$/.test(value)
}

export function isBusinessInvalidation(value: unknown): value is BusinessInvalidation {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  if (Object.keys(record).length !== 2 || record.version !== BUSINESS_EVENT_VERSION) return false
  const topics: unknown = record.topics
  if (!Array.isArray(topics) || topics.length === 0 || topics.length > BUSINESS_EVENT_MAX_TOPICS) return false
  if (topics.length === 1 && topics[0] === ALL_BUSINESS_TOPICS) return true
  return Array.from(topics).every(isBusinessTopic) && new Set(topics).size === topics.length
}
