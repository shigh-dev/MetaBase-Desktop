// src/renderer/src/features/settings/SettingsProvider.tsx

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState
} from 'react'
import type { ReactNode } from 'react'

import {
  SETTINGS_METHODS
} from '../../../../shared/contracts/settings'

import type {
  SettingsSnapshot,
  UpdateConfigurationRequest,
  UpdateOrganizationRequest,
  UpdatePreferencesRequest
} from '../../../../shared/contracts/settings'

import { setLanguage } from '../../i18n'
import { useTheme } from '../../theme/theme-provider'

interface SettingsIdentity {
  userId: string
  tenantId: string
  deviceId: string
}

type SettingsState = 'loading' | 'ready' | 'error'

type PreferenceChanges =
  Omit<UpdatePreferencesRequest, 'version'>

interface SettingsContextValue {
  state: SettingsState
  snapshot: SettingsSnapshot | null
  saving: boolean
  reload: () => Promise<void>
  updatePreferences: (
    changes: PreferenceChanges
  ) => Promise<void>
  updateOrganization: (
    request: UpdateOrganizationRequest
  ) => Promise<void>
  updateConfiguration: (
    request: UpdateConfigurationRequest
  ) => Promise<void>
}

interface SettingsProviderProps {
  identity: SettingsIdentity
  onCompanyChanged?: () => void
  children: ReactNode
}

const SettingsContext =
  createContext<SettingsContextValue | null>(null)

export function SettingsProvider({
  identity,
  onCompanyChanged,
  children
}: SettingsProviderProps): React.JSX.Element {
  const { setMode } = useTheme()

  const [state, setState] =
    useState<SettingsState>('loading')

  const [snapshot, setSnapshot] =
    useState<SettingsSnapshot | null>(null)

  const [saving, setSaving] = useState(false)

  const versionRef = useRef(0)
  const operationRef = useRef(false)

  const userId = identity.userId
  const tenantId = identity.tenantId

  const isExpected = useCallback(
    (value: SettingsSnapshot): boolean =>
      value.userId === userId &&
      value.tenant.id === tenantId,
    [userId, tenantId]
  )

  const applyAppearance = useCallback(
    async (
      value: SettingsSnapshot
    ): Promise<void> => {
      await setLanguage(value.preferences.language)
      await setMode(value.preferences.theme)
    },
    [setMode]
  )

  const reload = useCallback(
    async (): Promise<void> => {
      const version = ++versionRef.current

      setState('loading')

      try {
        const result =
          await window.api.rpc.invoke<SettingsSnapshot>(
            SETTINGS_METHODS.SNAPSHOT,
            null
          )

        if (
          version !== versionRef.current ||
          !result ||
          !isExpected(result)
        ) {
          if (
            version === versionRef.current
          ) {
            throw new Error('INVALID_SETTINGS_IDENTITY')
          }
          return
        }

        await applyAppearance(result)

        if (version !== versionRef.current) {
          return
        }

        setSnapshot(result)
        setState('ready')
      } catch {
        if (version !== versionRef.current) {
          return
        }

        setSnapshot(null)
        setState('error')
      }
    },
    [isExpected, applyAppearance]
  )

  useEffect(() => {
    void reload()

    return () => {
      versionRef.current += 1
    }
  }, [reload])

  const updatePreferences = useCallback(
    async (
      changes: PreferenceChanges
    ): Promise<void> => {
      if (
        operationRef.current ||
        !snapshot ||
        state !== 'ready'
      ) {
        throw new Error('SETTINGS_NOT_READY')
      }

      operationRef.current = true
      setSaving(true)

      try {
        const request: UpdatePreferencesRequest = {
          version: snapshot.preferences.version,
          ...changes
        }

        const result =
          await window.api.rpc.invoke<SettingsSnapshot>(
            SETTINGS_METHODS.UPDATE_PREFERENCES,
            request
          )

        if (!result || !isExpected(result)) {
          throw new Error('INVALID_SETTINGS_IDENTITY')
        }

        setSnapshot(result)

        if (
          changes.language !== undefined ||
          changes.theme !== undefined
        ) {
          await applyAppearance(result)
        }
      } finally {
        operationRef.current = false
        setSaving(false)
      }
    },
    [
      snapshot,
      state,
      isExpected,
      applyAppearance
    ]
  )

  const updateOrganization = useCallback(
    async (
      request: UpdateOrganizationRequest
    ): Promise<void> => {
      if (
        operationRef.current ||
        state !== 'ready'
      ) {
        throw new Error('SETTINGS_NOT_READY')
      }

      operationRef.current = true
      setSaving(true)

      try {
        const result =
          await window.api.rpc.invoke<SettingsSnapshot>(
            SETTINGS_METHODS.UPDATE_ORGANIZATION,
            request
          )

        if (!result || !isExpected(result)) {
          throw new Error('INVALID_SETTINGS_IDENTITY')
        }

        setSnapshot(result)
        onCompanyChanged?.()
      } finally {
        operationRef.current = false
        setSaving(false)
      }
    },
    [state, isExpected, onCompanyChanged]
  )

  const updateConfiguration = useCallback(
    async (
      request: UpdateConfigurationRequest
    ): Promise<void> => {
      if (
        operationRef.current ||
        state !== 'ready'
      ) {
        throw new Error('SETTINGS_NOT_READY')
      }

      operationRef.current = true
      setSaving(true)

      try {
        const result =
          await window.api.rpc.invoke<SettingsSnapshot>(
            SETTINGS_METHODS.UPDATE_CONFIGURATION,
            request
          )

        if (!result || !isExpected(result)) {
          throw new Error('INVALID_SETTINGS_IDENTITY')
        }

        setSnapshot(result)
      } finally {
        operationRef.current = false
        setSaving(false)
      }
    },
    [state, isExpected]
  )

  const value: SettingsContextValue = {
    state,
    snapshot,
    saving,
    reload,
    updatePreferences,
    updateOrganization,
    updateConfiguration
  }

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  )
}

export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext)

  if (!context) {
    throw new Error(
      'useSettings must be used inside SettingsProvider'
    )
  }

  return context
}