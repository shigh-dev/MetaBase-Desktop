// src\shared\contracts\workspace.ts
 export const WORKSPACE_METHODS = {
   CONTEXT: 'workspace.context'
 } as const

 export type WorkspaceScope =
   | 'TENANT'
   | 'LEGAL_ENTITY'
   | 'BRANCH'

 export interface WorkspaceUser {
   id: string
   username: string
   displayName: string
   avatarRevision: number
   hasAvatar: boolean
 }

 export interface WorkspaceTenant {
   id: string
   code: string
   name: string
 }

 export interface WorkspaceLegalEntity {
   id: string
   code: string
   name: string
 }

 export interface WorkspaceBranch {
   id: string
   legalEntityId: string
   code: string
   name: string
   timeZone: string
 }

 export interface WorkspaceDevice {
   id: string
   displayName: string
   legalEntityId: string | null
   branchId: string | null
 }

 export interface WorkspaceRole {
   id: string
   code: string
   name: string
   scope: WorkspaceScope
   legalEntityId: string | null
   branchId: string | null
 }

 export interface WorkspacePermission {
   code: string
   scope: WorkspaceScope
   legalEntityId: string | null
   branchId: string | null
 }

 export interface WorkspaceModuleAccess {
   readonly licensedFeatures: readonly string[]
   readonly registeredPermissionCodes: readonly string[]
   readonly licensedPermissionCodes: readonly string[]
 }

 export interface WorkspaceContextResult {
   user: WorkspaceUser
   tenant: WorkspaceTenant
   device: WorkspaceDevice
   legalEntities: WorkspaceLegalEntity[]
   branches: WorkspaceBranch[]
   activeBranchId: string | null
   roles: WorkspaceRole[]
   permissions: WorkspacePermission[]
   moduleAccess?: WorkspaceModuleAccess
 }

 export function isWorkspaceEmptyPayload(
   value: unknown
 ): value is null {
   return value === null
 }
