// src/main/modules/settings/settings.events.ts

import type { BusinessEventManifest } from '../../platform/events/business-event-registry'
import { SETTINGS_METHODS } from '../../../shared/contracts/settings'

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function versioned(value: unknown): value is Record<string, unknown> {
  return object(value) && typeof value.version === 'number' &&
    Number.isSafeInteger(value.version) && value.version > 0
}

function snapshot(value: unknown): boolean {
  return object(value) && typeof value.userId === 'string' && value.userId.length > 0 &&
    versioned(value.tenant) && typeof value.tenant.id === 'string' && value.tenant.id.length > 0 &&
    versioned(value.configuration) && typeof value.configuration.defaultCurrencyCode === 'string' &&
    typeof value.configuration.defaultTimeZone === 'string' &&
    versioned(value.preferences) && Array.isArray(value.activeCurrencies)
}

const manifest: BusinessEventManifest = {
  id: 'settings',
  rules: [
    { method: SETTINGS_METHODS.UPDATE_ORGANIZATION,
      topics: ['settings'],
      didCommit: (result) => snapshot(result) },
    { method: SETTINGS_METHODS.UPDATE_CONFIGURATION,
      topics: ['settings'],
      didCommit: (result) => snapshot(result) },
  ]
}

export default manifest
