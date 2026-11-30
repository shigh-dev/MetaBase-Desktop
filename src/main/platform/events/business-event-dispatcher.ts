// src/main/platform/events/business-event-dispatcher.ts

import {
  ALL_BUSINESS_TOPICS,
  BUSINESS_EVENT_MAX_TOPICS,
  BUSINESS_EVENT_VERSION,
  isBusinessTopic
} from '../../../shared/contracts/business-events/business-events'
import type { BusinessInvalidation } from '../../../shared/contracts/business-events/business-events'

interface PendingDelivery {
  readonly topics: Set<string>
  deliver: (event: BusinessInvalidation) => void
}

// Coalesces only within a trusted originating renderer frame. The router
// supplies the guarded transport; there is no broadcast or business payload.
export class BusinessEventDispatcher {
  private readonly pending = new Map<object, PendingDelivery>()

  constructor(private readonly delayMs = 50) {}

  enqueue(
    target: object,
    topics: readonly string[],
    deliver: (event: BusinessInvalidation) => void
  ): void {
    const valid = topics.filter(isBusinessTopic)
    if (valid.length === 0) return

    let entry = this.pending.get(target)
    if (!entry) {
      entry = { topics: new Set<string>(), deliver }
      this.pending.set(target, entry)
      setTimeout(() => this.flush(target), this.delayMs)
    }
    entry.deliver = deliver
    if (entry.topics.has(ALL_BUSINESS_TOPICS)) return
    for (const topic of valid) {
      entry.topics.add(topic)
      if (entry.topics.size > BUSINESS_EVENT_MAX_TOPICS) {
        entry.topics.clear()
        entry.topics.add(ALL_BUSINESS_TOPICS)
        break
      }
    }
  }

  private flush(target: object): void {
    const entry = this.pending.get(target)
    if (!entry) return
    this.pending.delete(target)
    try {
      entry.deliver({ version: BUSINESS_EVENT_VERSION, topics: [...entry.topics].sort() })
    } catch {
      // A destroyed or navigated renderer must not affect committed writes.
      console.error('[MetaBase] Business event delivery unavailable')
    }
  }
}
