
// src/shared/contracts/bootstrap.ts

export const BOOTSTRAP_CONTRACT_VERSION = 1 as const

export const BOOTSTRAP_IPC_CHANNELS = {
  GET_STATUS: 'metabase:bootstrap:get-status'
} as const

export type BootstrapState =
  | 'SETUP_REQUIRED'
  | 'DEVICE_ENROLLMENT_REQUIRED'
  | 'LOGIN_REQUIRED'
  | 'APP_READY'
  | 'BLOCKED'

interface BootstrapStatusBase {
  readonly contractVersion: typeof BOOTSTRAP_CONTRACT_VERSION
  readonly checkedAt: string
}

export type BootstrapStatus = Readonly<
  BootstrapStatusBase &
    (
      | {
          state: 'SETUP_REQUIRED'
          reason: 'NEW_INSTALLATION' | 'SETUP_INCOMPLETE'
        }
      | {
          state: 'DEVICE_ENROLLMENT_REQUIRED'
          reason: 'DEVICE_UNREGISTERED' | 'DEVICE_PENDING_APPROVAL'
        }
      | {
          state: 'LOGIN_REQUIRED'
          reason:
            | 'NO_SESSION'
            | 'SESSION_EXPIRED'
            | 'SESSION_REVOKED'
            | 'SESSION_LOCKED'
        }
      | {
          state: 'APP_READY'
          reason: null
        }
      | {
          state: 'BLOCKED'
          reason:
            | 'DATABASE_UNAVAILABLE'
            | 'DATABASE_MIGRATION_REQUIRED'
            | 'DATABASE_INTEGRITY_FAILED'
            | 'DEVICE_REVOKED'
            | 'DEVICE_COMPROMISED'
            | 'TENANT_INACTIVE'
            | 'INVALID_LOCAL_STATE'
        }
    )
>
