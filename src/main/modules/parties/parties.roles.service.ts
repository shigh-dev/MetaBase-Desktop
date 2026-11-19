import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import {
  isPartyRoleListRequest,
  isCreatePartyRoleRequest,
  isUpdatePartyRoleRequest,
  isChangePartyRoleStatusRequest
} from '../../../shared/contracts/party-roles'
import type {
  PartyRoleListRequest,
  PartyRoleListResult,
  PartyRoleRecord,
  PartyRoleValues,
  PartyRoleStatus,
  CreatePartyRoleRequest,
  UpdatePartyRoleRequest,
  ChangePartyRoleStatusRequest
} from '../../../shared/contracts/party-roles'
import { PARTIES_PERMISSIONS, authorizePartiesOperation } from './parties.permissions'
import type { PartiesActor } from './parties.permissions'
import { appendPartyDataAudit } from './parties.lifecycle.audit'

type Tx = Prisma.TransactionClient

const roleSelect = {
  id: true, tenantId: true, partyId: true, roleType: true, status: true,
  roleCode: true, description: true, internalNotes: true, isPreferred: true,
  isSystemProtected: true, statusReasonCode: true, version: true,
  activatedAt: true, suspendedAt: true, deactivatedAt: true,
  archivedAt: true, createdAt: true, updatedAt: true
} as const satisfies Prisma.PartyRoleSelect

type RoleRow = Prisma.PartyRoleGetPayload<{ select: typeof roleSelect }>

type Parent = {
  readonly privacyLevel: string
  readonly isSensitive: boolean
  readonly isSystemProtected: boolean
  readonly status: string
}

const transitions: Record<PartyRoleStatus, readonly PartyRoleStatus[]> = {
  ACTIVE: ['SUSPENDED', 'INACTIVE'],
  SUSPENDED: ['ACTIVE', 'INACTIVE'],
  INACTIVE: ['ACTIVE', 'ARCHIVED'],
  ARCHIVED: []
}

function invalid(): never { throw new RpcFault('INVALID_PAYLOAD') }
function denied(): never { throw new RpcFault('ACCESS_DENIED') }
function missing(): never { throw new RpcFault('INVALID_REQUEST') }
function conflict(): never { throw new RpcFault('CONFLICT') }

function privateParent(parent: Parent): boolean {
  return parent.isSensitive || parent.privacyLevel !== 'TENANT'
}

function requireVisible(parent: Parent, sensitiveRead: boolean): void {
  if (privateParent(parent) && !sensitiveRead) denied()
}

function requireWritable(parent: Parent, sensitiveRead: boolean, sensitiveManage: boolean): void {
  requireVisible(parent, sensitiveRead)
  if (parent.isSystemProtected || ['BLOCKED', 'MERGED', 'ARCHIVED'].includes(parent.status)) denied()
  if (privateParent(parent) && !sensitiveManage) denied()
}

function toRecord(row: RoleRow, sensitiveRead: boolean): PartyRoleRecord {
  return {
    id: row.id, tenantId: row.tenantId, partyId: row.partyId,
    roleType: row.roleType, status: row.status, roleCode: row.roleCode,
    description: row.description,
    internalNotes: sensitiveRead ? row.internalNotes : null,
    isPreferred: row.isPreferred, isSystemProtected: row.isSystemProtected,
    statusReasonCode: row.statusReasonCode, version: row.version,
    activatedAt: row.activatedAt.toISOString(),
    suspendedAt: row.suspendedAt?.toISOString() ?? null,
    deactivatedAt: row.deactivatedAt?.toISOString() ?? null,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }
}

function normalizeValues(values: PartyRoleValues): PartyRoleValues {
  return {
    ...(Object.hasOwn(values, 'roleCode') ? {
      roleCode: values.roleCode?.trim().toUpperCase() || null
    } : {}),
    ...(Object.hasOwn(values, 'description') ? {
      description: values.description?.normalize('NFKC').trim() || null
    } : {}),
    ...(Object.hasOwn(values, 'internalNotes') ? {
      internalNotes: values.internalNotes?.normalize('NFKC').trim() || null
    } : {}),
    ...(Object.hasOwn(values, 'isPreferred') ? { isPreferred: values.isPreferred } : {})
  }
}

function mapFailure(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') conflict()
    if (error.code === 'P2003') invalid()
    if (error.code === 'P2025') missing()
    if (error.code === 'P2034') throw new RpcFault('BUSY')
  }
  throw error
}

async function optionalSensitive(
  context: RpcContext,
  permission: typeof PARTIES_PERMISSIONS.SENSITIVE_VIEW | typeof PARTIES_PERMISSIONS.SENSITIVE_MANAGE
): Promise<boolean> {
  try {
    await authorizePartiesOperation(context, permission)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

async function parentOf(tx: Tx, actor: PartiesActor, partyId: string): Promise<Parent> {
  const parent = await tx.party.findFirst({
    where: { tenantId: actor.tenantId, id: partyId },
    select: { privacyLevel: true, isSensitive: true, isSystemProtected: true, status: true }
  })
  if (!parent) missing()
  return parent
}

async function roleOf(tx: Tx, actor: PartiesActor, partyId: string, roleId: string): Promise<RoleRow> {
  const role = await tx.partyRole.findFirst({
    where: { tenantId: actor.tenantId, partyId, id: roleId },
    select: roleSelect
  })
  if (!role) missing()
  return role
}

export class PartyRolesService {
  async list(context: RpcContext, request: PartyRoleListRequest): Promise<PartyRoleListResult> {
    if (!isPartyRoleListRequest(request)) invalid()
    const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.VIEW)
    const sensitiveRead = await optionalSensitive(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    const db = await connectDatabase()
    const parent = await parentOf(db, actor, request.partyId)
    requireVisible(parent, sensitiveRead)
    const items = await db.partyRole.findMany({
      where: {
        tenantId: actor.tenantId, partyId: request.partyId,
        ...(request.status && request.status !== 'ALL' ? { status: request.status } : {})
      },
      select: roleSelect,
      orderBy: [{ roleType: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      take: 2
    })
    return { items: items.map((row) => toRecord(row, sensitiveRead)) }
  }

  async create(context: RpcContext, request: CreatePartyRoleRequest): Promise<PartyRoleRecord> {
    if (!isCreatePartyRoleRequest(request)) invalid()
    const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.MANAGE)
    const sensitiveRead = await optionalSensitive(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    const sensitiveManage = await optionalSensitive(context, PARTIES_PERMISSIONS.SENSITIVE_MANAGE)
    if (request.internalNotes != null && request.internalNotes.trim() && !(sensitiveRead && sensitiveManage)) denied()
    const values = normalizeValues(request)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx: Tx) => {
        const parent = await parentOf(tx, actor, request.partyId)
        requireWritable(parent, sensitiveRead, sensitiveManage)
        const role = await tx.partyRole.create({
          data: {
            ...values, tenantId: actor.tenantId, partyId: request.partyId,
            roleType: request.roleType, status: 'ACTIVE',
            createdById: actor.userId, updatedById: actor.userId
          },
          select: roleSelect
        })
        await appendPartyDataAudit(tx, actor, {
          actionCode: 'PARTY_ROLE_CREATE', resourceType: 'PARTY_ROLE',
          before: null, after: role, partyId: request.partyId,
          changedFields: ['roleType', 'status', ...Object.keys(values)]
        })
        return toRecord(role, sensitiveRead)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapFailure(error) }
  }

  async update(context: RpcContext, request: UpdatePartyRoleRequest): Promise<PartyRoleRecord> {
    if (!isUpdatePartyRoleRequest(request)) invalid()
    const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.MANAGE)
    const sensitiveRead = await optionalSensitive(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    const sensitiveManage = await optionalSensitive(context, PARTIES_PERMISSIONS.SENSITIVE_MANAGE)
    if (Object.hasOwn(request.changes, 'internalNotes') && !(sensitiveRead && sensitiveManage)) denied()
    const changes = normalizeValues(request.changes)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx: Tx) => {
        const parent = await parentOf(tx, actor, request.partyId)
        requireWritable(parent, sensitiveRead, sensitiveManage)
        const current = await roleOf(tx, actor, request.partyId, request.roleId)
        if (current.isSystemProtected || current.status === 'ARCHIVED') denied()
        if (current.version !== request.version) conflict()
        const result = await tx.partyRole.updateMany({
          where: {
            id: request.roleId, tenantId: actor.tenantId,
            partyId: request.partyId, version: request.version,
            isSystemProtected: false, status: { not: 'ARCHIVED' }
          },
          data: { ...changes, updatedById: actor.userId, version: { increment: 1 } }
        })
        if (result.count !== 1) conflict()
        const after = await roleOf(tx, actor, request.partyId, request.roleId)
        await appendPartyDataAudit(tx, actor, {
          actionCode: 'PARTY_ROLE_UPDATE', resourceType: 'PARTY_ROLE',
          before: current, after, partyId: request.partyId,
          changedFields: Object.keys(changes)
        })
        return toRecord(after, sensitiveRead)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapFailure(error) }
  }

  async changeStatus(context: RpcContext, request: ChangePartyRoleStatusRequest): Promise<PartyRoleRecord> {
    if (!isChangePartyRoleStatusRequest(request)) invalid()
    const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.MANAGE)
    const sensitiveRead = await optionalSensitive(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    const sensitiveManage = await optionalSensitive(context, PARTIES_PERMISSIONS.SENSITIVE_MANAGE)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx: Tx) => {
        const parent = await parentOf(tx, actor, request.partyId)
        requireWritable(parent, sensitiveRead, sensitiveManage)
        const current = await roleOf(tx, actor, request.partyId, request.roleId)
        if (current.isSystemProtected) denied()
        if (current.version !== request.version) conflict()
        if (!transitions[current.status].includes(request.status)) invalid()
        const now = new Date()
        const result = await tx.partyRole.updateMany({
          where: {
            id: request.roleId, tenantId: actor.tenantId,
            partyId: request.partyId, version: request.version,
            status: current.status, isSystemProtected: false
          },
          data: {
            status: request.status,
            statusReasonCode: request.reasonCode ?? null,
            ...(request.status === 'ACTIVE' ? {
              activatedAt: now, suspendedAt: null, deactivatedAt: null
            } : {}),
            ...(request.status === 'SUSPENDED' ? { suspendedAt: now, isPreferred: false } : {}),
            ...(request.status === 'INACTIVE' ? { deactivatedAt: now, isPreferred: false } : {}),
            ...(request.status === 'ARCHIVED' ? { archivedAt: now, isPreferred: false } : {}),
            updatedById: actor.userId,
            version: { increment: 1 }
          }
        })
        if (result.count !== 1) conflict()
        const after = await roleOf(tx, actor, request.partyId, request.roleId)
        await appendPartyDataAudit(tx, actor, {
          actionCode: 'PARTY_ROLE_STATUS_CHANGE', resourceType: 'PARTY_ROLE',
          before: current, after, partyId: request.partyId,
          changedFields: ['status', 'statusReasonCode', 'isPreferred']
        })
        return toRecord(after, sensitiveRead)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapFailure(error) }
  }
}

export const partyRolesService = new PartyRolesService()
