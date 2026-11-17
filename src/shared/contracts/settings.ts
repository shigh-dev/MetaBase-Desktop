// src/shared/contracts/settings.ts

export const SETTINGS_METHODS = {
  SNAPSHOT: 'settings.snapshot',
  UPDATE_PREFERENCES: 'settings.preferences.update',
  UPDATE_ORGANIZATION: 'settings.organization.update',
  UPDATE_CONFIGURATION: 'settings.configuration.update'
} as const

export type SettingsLanguage = 'fa' | 'ps' | 'en'
export type SettingsTheme = 'system' | 'light' | 'dark'
export type SettingsLocale = 'fa-AF' | 'ps-AF' | 'en-US'

export interface SettingsTenant {
  id: string
  code: string
  name: string
  version: number
}

export interface SettingsLegalEntity {
  id: string
  code: string
  name: string
  legalName: string | null
  version: number
}

export interface SettingsConfiguration {
  version: number
  defaultCurrencyCode: string
  defaultLocale: SettingsLocale
  defaultTimeZone: string
}

export interface SettingsLegalEntityConfiguration {
  version: number
  defaultCurrencyCode: string
  defaultLocale: SettingsLocale
  defaultTimeZone: string
  functionalCurrencyCode: string
}

export interface SettingsPreferences {
  version: number
  language: SettingsLanguage
  theme: SettingsTheme
  compactModeEnabled: boolean
  defaultPageSize: number
  showHelpfulTips: boolean
  confirmDestructiveActions: boolean
}

export interface SettingsSnapshot {
  userId: string
  tenant: SettingsTenant
  legalEntity: SettingsLegalEntity | null
  configuration: SettingsConfiguration
  legalEntityConfiguration:
    | SettingsLegalEntityConfiguration
    | null
  preferences: SettingsPreferences
  activeCurrencies: readonly string[]
}

export interface UpdatePreferencesRequest {
  version: number
  language?: SettingsLanguage
  theme?: SettingsTheme
  compactModeEnabled?: boolean
  defaultPageSize?: number
  showHelpfulTips?: boolean
  confirmDestructiveActions?: boolean
}

export interface UpdateOrganizationRequest {
  tenant: {
    version: number
    name: string
  }
  legalEntity: {
    id: string
    version: number
    name: string
    legalName: string | null
  } | null
}

export interface UpdateConfigurationRequest {
  tenant: {
    version: number
    defaultCurrencyCode: string
    defaultLocale: SettingsLocale
    defaultTimeZone: string
  }
  legalEntity: {
    version: number
    defaultCurrencyCode: string
    defaultLocale: SettingsLocale
    defaultTimeZone: string
  } | null
}

function isObject(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  )
}

function hasKeys(
  value: Record<string, unknown>,
  allowed: readonly string[]
): boolean {
  return Object.keys(value).every(
    (key) => allowed.includes(key)
  )
}

function exactKeys(
  value: Record<string, unknown>,
  keys: readonly string[]
): boolean {
  return (
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  )
}

function isVersion(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value > 0
  )
}

function isName(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length >= 2 &&
    value.trim().length <= 120 &&
    value.length <= 160
  )
}

function isLegalName(
  value: unknown
): value is string | null {
  return (
    value === null ||
    (
      typeof value === 'string' &&
      value.trim().length >= 2 &&
      value.trim().length <= 200 &&
      value.length <= 240
    )
  )
}

function isLocale(
  value: unknown
): value is SettingsLocale {
  return (
    value === 'fa-AF' ||
    value === 'ps-AF' ||
    value === 'en-US'
  )
}

function isCurrencyCode(
  value: unknown
): value is string {
  return (
    typeof value === 'string' &&
    /^[A-Z]{3}$/.test(value)
  )
}

function isTimeZone(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    value.length < 2 ||
    value.length > 64
  ) {
    return false
  }

  try {
    new Intl.DateTimeFormat('en', {
      timeZone: value
    })
    return true
  } catch {
    return false
  }
}

function isConfigurationValues(
  value: Record<string, unknown>,
  withVersion = true
): boolean {
  const keys = [
    'defaultCurrencyCode',
    'defaultLocale',
    'defaultTimeZone'
  ]

  if (withVersion) {
    keys.unshift('version')
  }

  return (
    exactKeys(value, keys) &&
    (!withVersion || isVersion(value.version)) &&
    isCurrencyCode(value.defaultCurrencyCode) &&
    isLocale(value.defaultLocale) &&
    isTimeZone(value.defaultTimeZone)
  )
}

export function isSettingsEmptyPayload(
  value: unknown
): value is null {
  return value === null
}

export function isUpdatePreferencesRequest(
  value: unknown
): value is UpdatePreferencesRequest {
  if (
    !isObject(value) ||
    !hasKeys(value, [
      'version',
      'language',
      'theme',
      'compactModeEnabled',
      'defaultPageSize',
      'showHelpfulTips',
      'confirmDestructiveActions'
    ]) ||
    !isVersion(value.version) ||
    Object.keys(value).length < 2
  ) {
    return false
  }

  if (
    value.language !== undefined &&
    value.language !== 'fa' &&
    value.language !== 'ps' &&
    value.language !== 'en'
  ) {
    return false
  }

  if (
    value.theme !== undefined &&
    value.theme !== 'system' &&
    value.theme !== 'light' &&
    value.theme !== 'dark'
  ) {
    return false
  }

  for (const key of [
    'compactModeEnabled',
    'showHelpfulTips',
    'confirmDestructiveActions'
  ]) {
    if (
      value[key] !== undefined &&
      typeof value[key] !== 'boolean'
    ) {
      return false
    }
  }

  if (
    value.defaultPageSize !== undefined &&
    ![10, 25, 50, 100].includes(
      value.defaultPageSize as number
    )
  ) {
    return false
  }

  return true
}

export function isUpdateOrganizationRequest(
  value: unknown
): value is UpdateOrganizationRequest {
  if (
    !isObject(value) ||
    !exactKeys(value, ['tenant', 'legalEntity']) ||
    !isObject(value.tenant) ||
    !exactKeys(value.tenant, ['version', 'name']) ||
    !isVersion(value.tenant.version) ||
    !isName(value.tenant.name)
  ) {
    return false
  }

  if (value.legalEntity === null) {
    return true
  }

  const entity = value.legalEntity

  return (
    isObject(entity) &&
    exactKeys(entity, [
      'id',
      'version',
      'name',
      'legalName'
    ]) &&
    typeof entity.id === 'string' &&
    /^[0-9a-f-]{36}$/i.test(entity.id) &&
    isVersion(entity.version) &&
    isName(entity.name) &&
    isLegalName(entity.legalName)
  )
}

export function isUpdateConfigurationRequest(
  value: unknown
): value is UpdateConfigurationRequest {
  if (
    !isObject(value) ||
    !exactKeys(value, ['tenant', 'legalEntity']) ||
    !isObject(value.tenant) ||
    !isConfigurationValues(value.tenant)
  ) {
    return false
  }

  return (
    value.legalEntity === null ||
    (
      isObject(value.legalEntity) &&
      isConfigurationValues(value.legalEntity)
    )
  )
}