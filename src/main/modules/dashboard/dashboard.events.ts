// src/main/modules/dashboard/dashboard.events.ts

import type { BusinessEventManifest } from '../../platform/events/business-event-registry'
import { DASHBOARD_METHODS, isDashboardAlertSettingsRequest } from '../../../shared/contracts/dashboard/dashboard'

const manifest: BusinessEventManifest = {
  id: 'dashboard',
  rules: [{
    method: DASHBOARD_METHODS.UPDATE_ALERT_SETTINGS,
    topics: ['dashboard.alerts'],
    didCommit: (result, payload) => {
      if (!isDashboardAlertSettingsRequest(payload) || typeof result !== 'object' || result === null) return false
      const record = result as Record<string, unknown>
      const configuration = record.configuration
      if (typeof configuration !== 'object' || configuration === null) return false
      const saved = configuration as Record<string, unknown>
      return record.changed === true && record.legalEntityId === payload.legalEntityId && record.branchId === payload.branchId &&
        saved.version === payload.version + 1 && saved.lowStockUnits === payload.lowStockUnits && saved.expiryWarningDays === payload.expiryWarningDays
    }
  }]
}

export default manifest
