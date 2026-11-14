// src/renderer/src/i18n/registration/en.ts

import type { TranslationDictionary } from '../index'

const en: TranslationDictionary = {
  header: {
    setup: 'Initial setup'
  },

  controls: {
    language: 'Language',
    theme: 'Appearance',
    system: 'System',
    light: 'Light',
    dark: 'Dark'
  },

  hero: {
    badge: 'Secure setup',
    title: 'Create your workspace',
    description: 'Register your company, administrator, and first device.'
  },

  steps: {
    company: 'Company',
    administrator: 'Administrator',
    device: 'Device'
  },

  fields: {
    companyName: 'Company name',
    companyCode: 'Company code',
    legalName: 'Legal name (optional)',
    branchName: 'First branch name',
    branchCode: 'Branch code',
    username: 'Username',
    password: 'Password',
    confirmPassword: 'Confirm password',
    deviceName: 'Device name'
  },

  hints: {
    password: 'At least 12 characters. Avoid weak passwords.',
    license: 'After registration, a valid license is required before sign-in.'
  },

  actions: {
    back: 'Back',
    next: 'Continue',
    create: 'Create company',
    retry: 'Check again',
    togglePassword: 'Show or hide password'
  },

  errors: {
    blocked: 'Initial setup is unavailable.',
    INVALID_PAYLOAD: 'Some information is invalid.',
    CONFLICT: 'Initial registration has already been completed.',
    RATE_LIMITED: 'Too many requests. Try again later.',
    ACCESS_DENIED: 'This operation is not permitted.',
    UNAVAILABLE: 'The operation failed. Please try again.',
    SETTINGS: 'Unable to update settings.'
  }
}

export default en