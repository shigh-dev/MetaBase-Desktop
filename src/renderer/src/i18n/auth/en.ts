// src/renderer/src/i18n/auth/en.ts

import type { TranslationDictionary } from '../index'

const en: TranslationDictionary = {
  controls: {
    language: 'Language',
    theme: 'Appearance',
    system: 'System',
    light: 'Light',
    dark: 'Dark'
  },

  hero: {
    title: 'Your business. One workspace.',
    description:
      'Secure access to your business, branches, and daily operations.',
    security: 'Protected local access'
  },

  login: {
    title: 'Sign in',
    description: 'Enter your account credentials.'
  },

  fields: {
    username: 'Username',
    password: 'Password',
    currentPassword: 'Current password',
    newPassword: 'New password',
    confirmPassword: 'Confirm new password'
  },

  password: {
    title: 'Change password',
    description:
      'Update your account password to continue.'
  },

  lock: {
    title: 'Session locked'
  },

  actions: {
    login: 'Sign in',
    logout: 'Sign out',
    unlock: 'Unlock',
    retry: 'Check again',
    changePassword: 'Update password',
    togglePassword: 'Show or hide password'
  },

  errors: {
    blocked: 'Access restricted',
    security:
      'The application security state could not be verified.',
    INVALID_CREDENTIALS:
      'Invalid username or password.',
    RATE_LIMITED:
      'Too many attempts. Please try again later.',
    ACCESS_DENIED:
      'This operation is not permitted.',
    PASSWORD_POLICY:
      'The new password is invalid or does not match.',
    UNAVAILABLE:
      'The operation failed. Please try again.',
    SETTINGS:
      'Unable to update settings.'
  },

  footer: {
    local: 'Secure desktop access'
  },

  workspace: {
    navigation: 'Main navigation',
    overview: 'Overview',
    workspace: 'Workspace',
    welcome: 'Welcome',
    description: 'Your secure business workspace.',
    verified: 'Access verified',

    license: 'License',
    active: 'Active',
    licenseExpires: 'Valid until',

    session: 'Session',
    authenticated: 'Authenticated',
    sessionExpires: 'Session expires',

    device: 'Device',
    linked: 'Verified device',
    deviceDescription:
      'Access is bound to this registered installation.',

    accountSecurity: 'Account security',
    accountDescription:
      'Protect your workspace when leaving the device.',

    lock: 'Lock',
    logout: 'Sign out',

    blocked: 'Access restricted',
    blockedDescription:
      'Your license or session could not be verified.',
    retry: 'Check again',

    language: 'Language',
    appearance: 'Appearance',
    system: 'System',
    light: 'Light',
    dark: 'Dark',

    settingsError: 'Unable to change settings.',
    actionError: 'The operation could not be completed.'
  }
}

export default en