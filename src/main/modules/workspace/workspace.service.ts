// src\main\modules\workspace\workspace.service.ts
 import { connectDatabase } from '../../database/client'
 import {
   RpcFault
 } from '../../platform/ipc/rpc-router'
 import type {
   RpcContext
 } from '../../platform/ipc/rpc-router'

 import {
   authSessionService
 } from '../auth/auth.session'
 import {
   requireActiveLicense
 } from '../license/license.service'
 import {
   isFeatureModuleLicensed
 } from '../../platform/authorization/feature.authorization'

 import { getFeaturePermissions } from '../../platform/permissions/feature-permissions.registry'

 import type {
   WorkspaceBranch,
   WorkspaceContextResult,
   WorkspaceLegalEntity,
   WorkspacePermission,
   WorkspaceRole,
   WorkspaceScope
 } from '../../../shared/contracts/workspace'

 const SCOPE_LEVEL = {
   BRANCH: 1,
   LEGAL_ENTITY: 2,
   TENANT: 3,
   ANY: 3
 } as const

 function deny(): never {
   throw new RpcFault('ACCESS_DENIED')
 }

 interface EligiblePermission {
   code: string
   module: string
   status: string
   deprecatedAt: Date | null
   disabledAt: Date | null
 }

 function isWorkspacePermissionVisible(
   permission: EligiblePermission,
   features: readonly string[]
 ): boolean {
   return (
     permission.status === 'ACTIVE' &&
     permission.deprecatedAt === null &&
     permission.disabledAt === null &&
     isFeatureModuleLicensed(
       permission.module,
       permission.code,
       features
     )
   )
 }

 export class WorkspaceService {
   async getContext(
     context: RpcContext
   ): Promise<WorkspaceContextResult> {
     const principal = context.principal

     if (principal.kind !== 'session') {
       deny()
     }

     const session = await authSessionService
       .requireAuthenticated(context.senderId)
       .catch(() => deny())

     if (
       session.sessionId !== principal.sessionId ||
       session.userId !== principal.userId ||
       session.tenantId !== principal.tenantId ||
       session.deviceId !== principal.deviceId
     ) {
       deny()
     }

     const license = await requireActiveLicense()
       .catch(() => deny())

     if (license.tenantId !== principal.tenantId) {
       deny()
     }

     const prisma = await connectDatabase()
     const now = new Date()

     const [
       tenant,
       user,
       membership,
       device,
       legalEntityRows,
       branchRows,
       assignmentRows
     ] = await Promise.all([
       prisma.tenant.findUnique({
         where: { id: principal.tenantId },
         select: {
           id: true,
           code: true,
           name: true,
           status: true,
           archivedAt: true
         }
       }),

       prisma.user.findUnique({
         where: { id: principal.userId },
         select: {
           id: true,
           username: true,
           status: true,
           profile: { select: { displayName: true, status: true, archivedAt: true, avatarMediaAssetId: true, avatarRevision: true } }
         }
       }),

       prisma.userMembership.findUnique({
         where: {
           tenantId_userId: {
             tenantId: principal.tenantId,
             userId: principal.userId
           }
         },
         select: {
           id: true,
           status: true,
           displayAlias: true,
           archivedAt: true,
           expiresAt: true
         }
       }),

       prisma.device.findFirst({
         where: {
           id: principal.deviceId,
           tenantId: principal.tenantId
         },
         select: {
           id: true,
           displayName: true,
           legalEntityId: true,
           branchId: true,
           status: true,
           trustStatus: true,
           revokedAt: true,
           archivedAt: true,
           requiresReauthentication: true
         }
       }),

       prisma.legalEntity.findMany({
         where: {
           tenantId: principal.tenantId,
           status: 'ACTIVE',
           archivedAt: null
         },
         select: {
           id: true,
           code: true,
           name: true
         },
         orderBy: { name: 'asc' }
       }),

       prisma.branch.findMany({
         where: {
           tenantId: principal.tenantId,
           status: 'ACTIVE',
           archivedAt: null
         },
         select: {
           id: true,
           legalEntityId: true,
           code: true,
           name: true,
           timeZone: true
         },
         orderBy: { name: 'asc' }
       }),

       prisma.roleAssignment.findMany({
         where: {
           tenantId: principal.tenantId,
           membershipId: session.membershipId,
           status: 'ACTIVE',
           revokedAt: null,
           validFrom: { lte: now },
           OR: [
             { validUntil: null },
             { validUntil: { gt: now } }
           ]
         },
         include: {
           role: {
             include: {
               rolePermissions: {
                 where: {
                   status: 'ACTIVE',
                   revokedAt: null,
                   validFrom: { lte: now },
                   OR: [
                     { validUntil: null },
                     { validUntil: { gt: now } }
                   ]
                 },
                 include: {
                   permission: true
                 }
               }
             }
           }
         }
       })
     ])

     if (
       !tenant ||
       tenant.status !== 'ACTIVE' ||
       tenant.archivedAt !== null ||
       !user ||
       user.status !== 'ACTIVE' ||
       !membership ||
       membership.id !== session.membershipId ||
       membership.status !== 'ACTIVE' ||
       membership.archivedAt !== null ||
       (
         membership.expiresAt !== null &&
         membership.expiresAt <= now
       ) ||
       !device ||
       device.status !== 'ACTIVE' ||
       device.trustStatus !== 'VERIFIED' ||
       device.revokedAt !== null ||
       device.archivedAt !== null ||
       device.requiresReauthentication
     ) {
       deny()
     }

     const legalEntityIds = new Set(
       legalEntityRows.map((entity) => entity.id)
     )

     const branchLookup = new Map(
       branchRows.map((branch) => [branch.id, branch])
     )

     const assignments = assignmentRows.filter((item) => {
       const role = item.role

       if (
         role.tenantId !== principal.tenantId ||
         role.ownerKey !== principal.tenantId ||
         role.kind !== 'TENANT' ||
         role.status !== 'ACTIVE' ||
         role.archivedAt !== null
       ) {
         return false
       }

       const hasPermission = role.rolePermissions.some(
         (entry) =>
           isWorkspacePermissionVisible(
             entry.permission,
             license.features
           )
       )

       if (!hasPermission) {
         return false
       }

       if (item.scope === 'TENANT') {
         return (
           item.targetKey === `TENANT:${principal.tenantId}` &&
           item.legalEntityId === null &&
           item.branchId === null
         )
       }

       if (item.scope === 'LEGAL_ENTITY') {
         return (
           item.legalEntityId !== null &&
           item.branchId === null &&
           legalEntityIds.has(item.legalEntityId) &&
           item.targetKey ===
             `LEGAL_ENTITY:${item.legalEntityId}`
         )
       }

       if (
         item.scope !== 'BRANCH' ||
         item.legalEntityId === null ||
         item.branchId === null
       ) {
         return false
       }

       const branch = branchLookup.get(item.branchId)

       return (
         branch !== undefined &&
         branch.legalEntityId === item.legalEntityId &&
         legalEntityIds.has(item.legalEntityId) &&
         item.targetKey === `BRANCH:${item.branchId}`
       )
     })

     if (assignments.length === 0) {
       deny()
     }

     const tenantWide = assignments.some(
       (item) => item.scope === 'TENANT'
     )

     const allowedEntityIds = new Set<string>()
     const allowedBranchIds = new Set<string>()

     for (const assignment of assignments) {
       if (assignment.legalEntityId !== null) {
         allowedEntityIds.add(
           assignment.legalEntityId
         )
       }

       if (
         assignment.scope === 'BRANCH' &&
         assignment.branchId !== null
       ) {
         allowedBranchIds.add(
           assignment.branchId
         )
       }
     }

     const legalEntities: WorkspaceLegalEntity[] =
       legalEntityRows.filter(
         (entity) =>
           tenantWide ||
           allowedEntityIds.has(entity.id)
       )

     const branches: WorkspaceBranch[] =
       branchRows.filter(
         (branch) =>
           legalEntityIds.has(branch.legalEntityId) &&
           (
             tenantWide ||
             allowedEntityIds.has(branch.legalEntityId) &&
               assignments.some(
                 (item) =>
                   item.scope === 'LEGAL_ENTITY' &&
                   item.legalEntityId === branch.legalEntityId
               ) ||
             allowedBranchIds.has(branch.id)
           )
       )

     const roles: WorkspaceRole[] = assignments.map(
       (assignment) => ({
         id: assignment.role.id,
         code: assignment.role.code,
         name: assignment.role.name,
         scope: assignment.scope,
         legalEntityId:
           assignment.scope === 'TENANT'
             ? null
             : assignment.legalEntityId,
         branchId:
           assignment.scope === 'BRANCH'
             ? assignment.branchId
             : null
       })
     )

     const permissionMap = new Map<
       string,
       WorkspacePermission
     >()

     const addPermission = (
       code: string,
       scope: WorkspaceScope,
       legalEntityId: string | null,
       branchId: string | null
     ): void => {
       const key = [
         code,
         scope,
         legalEntityId ?? '',
         branchId ?? ''
       ].join('|')

       if (!permissionMap.has(key)) {
         permissionMap.set(key, {
           code,
           scope,
           legalEntityId,
           branchId
         })
       }
     }

     for (const assignment of assignments) {
       for (const entry of assignment.role.rolePermissions) {
         const permission = entry.permission

         if (
           !isWorkspacePermissionVisible(
             permission,
             license.features
           )
         ) {
           continue
         }

         const level = SCOPE_LEVEL[permission.allowedScope]

         if (assignment.scope === 'TENANT') {
           if (level >= SCOPE_LEVEL.TENANT) {
             addPermission(
               permission.code,
               'TENANT',
               null,
               null
             )
           } else if (level >= SCOPE_LEVEL.LEGAL_ENTITY) {
             for (const entity of legalEntities) {
               addPermission(
                 permission.code,
                 'LEGAL_ENTITY',
                 entity.id,
                 null
               )
             }
           } else {
             for (const branch of branches) {
               addPermission(
                 permission.code,
                 'BRANCH',
                 branch.legalEntityId,
                 branch.id
               )
             }
           }

           continue
         }

         if (
           assignment.scope === 'LEGAL_ENTITY' &&
           assignment.legalEntityId !== null
         ) {
           if (level >= SCOPE_LEVEL.LEGAL_ENTITY) {
             addPermission(
               permission.code,
               'LEGAL_ENTITY',
               assignment.legalEntityId,
               null
             )
           } else {
             for (const branch of branches) {
               if (
                 branch.legalEntityId ===
                 assignment.legalEntityId
               ) {
                 addPermission(
                   permission.code,
                   'BRANCH',
                   branch.legalEntityId,
                   branch.id
                 )
               }
             }
           }

           continue
         }

         if (
           assignment.scope === 'BRANCH' &&
           assignment.legalEntityId !== null &&
           assignment.branchId !== null
         ) {
           addPermission(
             permission.code,
             'BRANCH',
             assignment.legalEntityId,
             assignment.branchId
           )
         }
       }
     }

     const activeBranch = branches.find(
       (branch) =>
         branch.id === device.branchId &&
         branch.legalEntityId === device.legalEntityId
     )

     const currentSession = await authSessionService
       .requireAuthenticated(context.senderId)
       .catch(() => deny())

     if (
       currentSession.sessionId !== session.sessionId ||
       currentSession.userId !== principal.userId ||
       currentSession.tenantId !== principal.tenantId ||
       currentSession.deviceId !== principal.deviceId ||
       currentSession.membershipId !== session.membershipId
     ) {
       deny()
     }

     const ownerAccess = assignments.some((assignment) =>
       assignment.scope === 'TENANT' &&
       assignment.role.code === 'OWNER' &&
       assignment.role.isSystemProtected &&
       !assignment.role.isAssignable
     )

     const registeredPermissions = ownerAccess ? getFeaturePermissions() : []
     const moduleAccess = ownerAccess ? {
       licensedFeatures: [...license.features].sort(),
       registeredPermissionCodes: registeredPermissions.map((permission) => permission.code).sort(),
       licensedPermissionCodes: registeredPermissions.filter((permission) =>
         isFeatureModuleLicensed(permission.module, permission.code, license.features)
       ).map((permission) => permission.code).sort()
     } : undefined

     return {
       user: {
         id: user.id,
         username: user.username ?? session.username,
         displayName:
           (user.profile?.status === 'ACTIVE' && user.profile.archivedAt === null ? user.profile.displayName.trim() : '') ||
           membership.displayAlias?.trim() ||
           user.username ||
           session.username,
         avatarRevision: user.profile?.status === 'ACTIVE' && user.profile.archivedAt === null ? user.profile.avatarRevision : 0,
         hasAvatar: user.profile?.status === 'ACTIVE' && user.profile.archivedAt === null && user.profile.avatarMediaAssetId !== null
       },
       tenant: {
         id: tenant.id,
         code: tenant.code,
         name: tenant.name
       },
       device: {
         id: device.id,
         displayName: device.displayName,
         legalEntityId: device.legalEntityId,
         branchId: device.branchId
       },
       legalEntities,
       branches,
       activeBranchId: activeBranch?.id ?? null,
       roles,
       permissions: [...permissionMap.values()],
       ...(moduleAccess === undefined ? {} : { moduleAccess })
     }
   }
 }

 export const workspaceService = new WorkspaceService()
