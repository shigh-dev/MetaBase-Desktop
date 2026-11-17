// src/main/modules/settings/settings.module.ts

import {
  SETTINGS_METHODS,
  isSettingsEmptyPayload,
  isUpdatePreferencesRequest,
  isUpdateOrganizationRequest,
  isUpdateConfigurationRequest
} from '../../../shared/contracts/settings'

import {
  defineRpcOperation
} from '../../platform/ipc/rpc-router'

import {
  defineBackendModule
} from '../../platform/modules/registry'

import {
  settingsService
} from './settings.service'

export default defineBackendModule({
  id: 'settings',

  operations: [
    defineRpcOperation({
      method: SETTINGS_METHODS.SNAPSHOT,
      access: 'session',
      policy: 'settings.self',
      validate: isSettingsEmptyPayload,
      handle: (context) =>
        settingsService.getSnapshot(context)
    }),

    defineRpcOperation({
      method: SETTINGS_METHODS.UPDATE_PREFERENCES,
      access: 'session',
      policy: 'settings.self',
      validate: isUpdatePreferencesRequest,
      handle: (context, payload) =>
        settingsService.updatePreferences(
          context,
          payload
        )
    }),

    defineRpcOperation({
      method: SETTINGS_METHODS.UPDATE_ORGANIZATION,
      access: 'session',
      policy: 'organization.manage',
      validate: isUpdateOrganizationRequest,
      handle: (context, payload) =>
        settingsService.updateOrganization(
          context,
          payload
        )
    }),

    defineRpcOperation({
      method: SETTINGS_METHODS.UPDATE_CONFIGURATION,
      access: 'session',
      policy: 'settings.manage',
      validate: isUpdateConfigurationRequest,
      handle: (context, payload) =>
        settingsService.updateConfiguration(
          context,
          payload
        )
    })
  ]
})