// src/renderer/src/i18n/license/en.ts

import type { TranslationDictionary } from '../index'

const en: TranslationDictionary = {
  header: {
    subtitle: 'License activation'
  },

  controls: {
    language: 'Language',
    theme: 'Appearance',
    system: 'System',
    light: 'Light',
    dark: 'Dark'
  },

  hero: {
    title: 'Activate MetaBase',
    description: 'A valid offline license is required before sign-in.'
  },

  form: {
    title: 'License key',
    subtitle: 'Enter your digitally signed license.'
  },

  request: {
    title: 'Device activation request',
    description: 'Provide these public identifiers to your license issuer.'
  },

  actions: {
    activate: 'Activate license',
    retry: 'Check again'
  },

  status: {
    REQUIRED: 'Your license has not been activated.',
    ACTIVE: 'Your license is valid and active.',
    EXPIRED: 'Your license has expired.',
    INVALID: 'This license is invalid.',
    REVOKED: 'This license has been revoked.',
    DEVICE_MISMATCH: 'This license does not match this device.',
    TENANT_MISMATCH: 'This license belongs to another company.',
    CLOCK_UNTRUSTED: 'The system clock cannot be trusted.',
    BLOCKED: 'License security verification failed.'
  },

  errors: {
    blocked: 'License activation is restricted.',
    INVALID_PAYLOAD: 'The license format or signature is invalid.',
    ACCESS_DENIED: 'This license or device is not authorized.',
    UNAVAILABLE: 'Activation failed. Please try again.',
    SETTINGS: 'Unable to update settings.'
  }
}

export default en