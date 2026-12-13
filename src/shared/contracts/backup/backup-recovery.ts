// src/shared/contracts/backup/backup-recovery.ts

export type RecoveryStage = 'inspect' | 'authenticate' | 'staging' | 'migrate' | 'validate' | 'commit' | 'restart' | 'rollback'
export interface RecoverySummary { readonly backupId: string; readonly tenantId: string; readonly createdAt: string; readonly migrationCount: number; readonly tableCount: number; readonly mediaIncluded: false }
export interface RecoveryProgress { readonly stage: RecoveryStage; readonly records: string }
// File selection, authorization and destructive commit remain main-process operations.
export interface RecoveryConfirmation { readonly operationId: string; readonly replaceExisting: boolean }
