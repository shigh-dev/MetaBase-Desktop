// src/renderer/src/i18n/bootstrap/en.ts

import type { TranslationDictionary } from '../index'

const en: TranslationDictionary = {
  brand: {
    edition: 'Desktop'
  },

  accessibility: {
    skip: 'Skip to main content'
  },

  controls: {
    language: 'Language',
    theme: 'Appearance',
    fa: 'Dari',
    ps: 'Pashto',
    en: 'English',
    system: 'System',
    light: 'Light',
    dark: 'Dark',
    retry: 'Check again',
    checking: 'Checking...',
    languageError: 'Unable to change language.',
    themeError: 'Unable to change appearance.'
  },

  hero: {
    eyebrow: 'Secure workspace',
    title: 'Business management with greater confidence.',
    description:
      'A unified workspace for professional management of companies, branches, and daily operations.',
    offline: 'Offline-ready',
    security: 'Access control',
    languages: 'Multilingual'
  },

  states: {
    LOADING: {
      label: 'Checking',
      title: 'Preparing your workspace',
      description: 'Checking the application and local data.',
      hint: 'Please wait until verification is complete.'
    },

    SETUP_REQUIRED: {
      label: 'Initial setup',
      title: 'Create your workspace',
      description: 'A company and primary administrator are required to get started.',
      hint: 'Company setup will be available in the next stage.'
    },

    DEVICE_ENROLLMENT_REQUIRED: {
      label: 'Device verification',
      title: 'This device needs approval',
      description: 'The device must be securely registered and verified before access.',
      hint: 'Only trusted devices can continue.'
    },

    LOGIN_REQUIRED: {
      label: 'Authentication',
      title: 'Sign in required',
      description: 'Your identity must be verified before accessing the workspace.',
      hint: 'Secure sign-in will be enabled during the authentication stage.'
    },

    APP_READY: {
      label: 'Ready',
      title: 'Your workspace is ready',
      description: 'Initial checks completed successfully.',
      hint: 'The main workspace will be enabled after session management is complete.'
    },

    BLOCKED: {
      label: 'Restricted access',
      title: 'Attention required',
      description: 'Access is temporarily restricted to protect your information.',
      hint: 'Business data remains inaccessible until the issue is resolved.'
    },

    REQUEST_FAILED: {
      label: 'Connection error',
      title: 'Unable to check status',
      description: 'The application could not communicate with its internal service.',
      hint: 'Try checking again.'
    }
  },

  reasons: {
    NEW_INSTALLATION: 'No company or primary administrator has been registered.',
    SETUP_INCOMPLETE: 'Initial setup must be completed.',
    DEVICE_UNREGISTERED: 'This device has not been registered.',
    DEVICE_PENDING_APPROVAL: 'Device security verification is incomplete.',
    NO_SESSION: 'No valid user session is available.',
    SESSION_EXPIRED: 'Your session has expired.',
    SESSION_REVOKED: 'Your session has been revoked.',
    SESSION_LOCKED: 'Authentication is required again.',
    DATABASE_UNAVAILABLE: 'The local database is unavailable.',
    DATABASE_MIGRATION_REQUIRED: 'The database schema requires an update.',
    DATABASE_INTEGRITY_FAILED: 'The database integrity check failed.',
    DEVICE_REVOKED: 'This device has been revoked or suspended.',
    DEVICE_COMPROMISED: 'The security of this device cannot be verified.',
    TENANT_INACTIVE: 'No active, authorized company was found.',
    INVALID_LOCAL_STATE: 'The local application state is invalid.'
  },

  status: {
    lastCheck: 'Last checked',
    notAvailable: 'Unavailable'
  },

  footer: {
    local: 'Local workspace',
    copyright: 'MetaBase Desktop'
  }
}

export default en