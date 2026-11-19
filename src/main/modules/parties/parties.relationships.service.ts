import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import {
  isPartyRelationshipListRequest,
  isCreatePartyRelationshipRequest,
  isUpdatePartyRelationshipRequest,
  isChangePartyRelationshipStatusRequest
} from '../../../shared/contracts/party-relationships'
import type {
  PartyRelationshipListRequest, PartyRelationshipListResult,
  CreatePartyRelationshipRequest, UpdatePartyRelationshipRequest,
  ChangePartyRelationshipStatusRequest, PartyRelationshipValues,
  PartyRelationshipRecord, PartyRelationshipStatus, PartyRelationshipType
} from '../../../shared/contracts/party-relationships'
import { PARTIES_PERMISSIONS, authorizePartiesOperation } from './parties.permissions'
import type { PartiesActor } from './parties.permissions'
import { appendPartyDataAudit } from './parties.lifecycle.audit'

type Tx = Prisma.TransactionClient

const select = {
  id: true, tenantId: true, sourcePartyId: true, targetPartyId: true,
  relationshipType: true, status: true, relationshipCode: true,
  description: true, internalNotes: true, validFrom: true, validUntil: true,
  isVerified: true, verifiedAt: true, sourceReference: true,
  supportingDocumentReference: true, suspendedAt: true, endedAt: true,
  revokedAt: true, version: true, createdAt: true, updatedAt: true,
  sourceParty: { select: { code: true, displayName: true } },
  targetParty: { select: { code: true, displayName: true } }
} as const satisfies Prisma.PartyRelationshipSelect

type Row = Prisma.PartyRelationshipGetPayload<{ select: typeof select }>
type Parent = { readonly id: string; readonly privacyLevel: string; readonly isSensitive: boolean;
  readonly isSystemProtected: boolean; readonly status: string }

const transitions: Record<PartyRelationshipStatus, readonly PartyRelationshipStatus[]> = {
  ACTIVE: ['SUSPENDED', 'ENDED', 'REVOKED'],
  SUSPENDED: ['ACTIVE', 'ENDED', 'REVOKED'],
  ENDED: [], REVOKED: []
}
const reversedTypes: Partial<Record<PartyRelationshipType, PartyRelationshipType>> = {
  PARENT_ORGANIZATION: 'SUBSIDIARY', SUBSIDIARY: 'PARENT_ORGANIZATION',
  GUARANTOR: 'GUARANTEED_BY', GUARANTEED_BY: 'GUARANTOR',
  REPRESENTATIVE: 'REPRESENTED_BY', REPRESENTED_BY: 'REPRESENTATIVE',
  AFFILIATE: 'AFFILIATE', GROUP_MEMBER: 'GROUP_MEMBER', RELATED_PARTY: 'RELATED_PARTY'
}

function invalid(): never { throw new RpcFault('INVALID_PAYLOAD') }
function denied(): never { throw new RpcFault('ACCESS_DENIED') }
function missing(): never { throw new RpcFault('INVALID_REQUEST') }
function conflict(): never { throw new RpcFault('CONFLICT') }
function isPrivate(p: Parent): boolean { return p.isSensitive || p.privacyLevel !== 'TENANT' }
function checkRead(p: Parent, sensitiveView: boolean): void {
  if (isPrivate(p) && !sensitiveView) denied()
}
function checkWrite(p: Parent, sensitiveView: boolean, sensitiveManage: boolean, activating: boolean): void {
  checkRead(p, sensitiveView)
  if (p.isSystemProtected || ['BLOCKED', 'MERGED', 'ARCHIVED'].includes(p.status)) denied()
  if (activating && p.status !== 'ACTIVE') invalid()
  if (isPrivate(p) && !sensitiveManage) denied()
}
function asRecord(row: Row, sensitiveView: boolean): PartyRelationshipRecord {
  return {
    id: row.id, tenantId: row.tenantId,
    sourcePartyId: row.sourcePartyId, targetPartyId: row.targetPartyId,
    sourcePartyCode: row.sourceParty.code, sourcePartyName: row.sourceParty.displayName,
    targetPartyCode: row.targetParty.code, targetPartyName: row.targetParty.displayName,
    relationshipType: row.relationshipType, status: row.status,
    relationshipCode: row.relationshipCode, description: row.description,
    internalNotes: sensitiveView ? row.internalNotes : null,
    sourceReference: sensitiveView ? row.sourceReference : null,
    supportingDocumentReference: sensitiveView ? row.supportingDocumentReference : null,
    validFrom: row.validFrom.toISOString(), validUntil: row.validUntil?.toISOString() ?? null,
    isVerified: row.isVerified, verifiedAt: row.verifiedAt?.toISOString() ?? null,
    suspendedAt: row.suspendedAt?.toISOString() ?? null,
    endedAt: row.endedAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    version: row.version, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString()
  }
}
function normalized(values: PartyRelationshipValues): Prisma.PartyRelationshipUncheckedUpdateInput {
  const result: Record<string, unknown> = {}
  const allowed = ['relationshipCode', 'description', 'internalNotes', 'sourceReference',
    'supportingDocumentReference', 'validFrom', 'validUntil']
  for (const [key, value] of Object.entries(values)) {
    if (!allowed.includes(key)) continue
    if (key === 'validFrom' || key === 'validUntil') {
      result[key] = value === null ? null : new Date(value as string)
    } else if (typeof value === 'string') {
      result[key] = value.normalize('NFKC').trim() || null
    } else {
      result[key] = value
    }
  }
  if (typeof result.relationshipCode === 'string') {
    result.relationshipCode = result.relationshipCode.toUpperCase()
  }
  return result as unknown as Prisma.PartyRelationshipUncheckedUpdateInput
}
function sensitiveChanges(values: PartyRelationshipValues): boolean {
  return ['internalNotes', 'sourceReference', 'supportingDocumentReference']
    .some((key) => Object.hasOwn(values, key))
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
async function optionalPermission(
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
async function party(tx: Tx, actor: PartiesActor, id: string): Promise<Parent> {
  const row = await tx.party.findFirst({
    where: { id, tenantId: actor.tenantId },
    select: { id: true, privacyLevel: true, isSensitive: true, isSystemProtected: true, status: true }
  })
  if (!row) missing()
  return row
}
async function findRelationship(tx: Tx, actor: PartiesActor, partyId: string, id: string): Promise<Row> {
  const row = await tx.partyRelationship.findFirst({
    where: {
      tenantId: actor.tenantId, id,
      OR: [{ sourcePartyId: partyId }, { targetPartyId: partyId }]
    }, select
  })
  if (!row) missing()
  return row
}
async function endpoints(
  tx: Tx, actor: PartiesActor, sourceId: string, targetId: string,
  sensitiveView: boolean, sensitiveManage: boolean, activating: boolean
): Promise<void> {
  if (sourceId === targetId) invalid()
  const source = await party(tx, actor, sourceId)
  const target = await party(tx, actor, targetId)
  checkWrite(source, sensitiveView, sensitiveManage, activating)
  checkWrite(target, sensitiveView, sensitiveManage, activating)
}
async function noReciprocalDuplicate(
  tx: Tx, tenantId: string, sourcePartyId: string, targetPartyId: string, type: PartyRelationshipType
): Promise<void> {
  const reverse = reversedTypes[type]
  if (!reverse) return
  const existing = await tx.partyRelationship.findFirst({
    where: { tenantId, sourcePartyId: targetPartyId, targetPartyId: sourcePartyId, relationshipType: reverse },
    select: { id: true }
  })
  if (existing) conflict()
}
async function noHierarchyCycle(
  tx: Tx, tenantId: string, sourceId: string, targetId: string, type: PartyRelationshipType
): Promise<void> {
  if (type !== 'PARENT_ORGANIZATION' && type !== 'SUBSIDIARY') return
  const parent = type === 'PARENT_ORGANIZATION' ? sourceId : targetId
  const child = type === 'PARENT_ORGANIZATION' ? targetId : sourceId
  const edges = await tx.partyRelationship.findMany({
    where: { tenantId, relationshipType: { in: ['PARENT_ORGANIZATION', 'SUBSIDIARY'] },
      status: { in: ['ACTIVE', 'SUSPENDED'] } },
    select: { sourcePartyId: true, targetPartyId: true, relationshipType: true },
    take: 3001
  })
  if (edges.length > 3000) throw new RpcFault('BUSY')
  const graph = new Map<string, string[]>()
  for (const edge of edges) {
    const from = edge.relationshipType === 'PARENT_ORGANIZATION' ? edge.sourcePartyId : edge.targetPartyId
    const to = edge.relationshipType === 'PARENT_ORGANIZATION' ? edge.targetPartyId : edge.sourcePartyId
    const list = graph.get(from) ?? []
    list.push(to)
    graph.set(from, list)
  }
  const visited = new Set<string>()
  const pending = [child]
  while (pending.length) {
    const current = pending.pop() as string
    if (current === parent) conflict()
    if (visited.has(current)) continue
    visited.add(current)
    if (visited.size > 3001) throw new RpcFault('BUSY')
    pending.push(...(graph.get(current) ?? []))
  }
}
function validatePeriod(from: Date, until: Date | null, active: boolean): void {
  if (until !== null && until <= from) invalid()
  if (active && until !== null && until <= new Date()) invalid()
}

export class PartyRelationshipsService {
  async list(context: RpcContext, request: PartyRelationshipListRequest): Promise<PartyRelationshipListResult> {
    if (!isPartyRelationshipListRequest(request)) invalid()
    const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.VIEW)
    const sensitiveView = await optionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    const db = await connectDatabase()
    checkRead(await party(db, actor, request.partyId), sensitiveView)
    const where: Prisma.PartyRelationshipWhereInput = {
      tenantId: actor.tenantId,
      ...(request.direction === 'OUTGOING' ? { sourcePartyId: request.partyId } :
        request.direction === 'INCOMING' ? { targetPartyId: request.partyId } :
          { OR: [{ sourcePartyId: request.partyId }, { targetPartyId: request.partyId }] }),
      ...(request.status && request.status !== 'ALL' ? { status: request.status } : {}),
      ...(request.relationshipType && request.relationshipType !== 'ALL' ? { relationshipType: request.relationshipType } : {}),
      ...(!sensitiveView ? {
        sourceParty: { privacyLevel: 'TENANT', isSensitive: false },
        targetParty: { privacyLevel: 'TENANT', isSensitive: false }
      } : {})
    }
    const [items, total] = await Promise.all([
      db.partyRelationship.findMany({
        where, select,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (request.page - 1) * request.pageSize, take: request.pageSize
      }),
      db.partyRelationship.count({ where })
    ])
    return { items: items.map((row) => asRecord(row, sensitiveView)), total,
      page: request.page, pageSize: request.pageSize }
  }

  async create(context: RpcContext, request: CreatePartyRelationshipRequest): Promise<PartyRelationshipRecord> {
    if (!isCreatePartyRelationshipRequest(request)) invalid()
    const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.MANAGE)
    const sensitiveView = await optionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    const sensitiveManage = await optionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_MANAGE)
    if (sensitiveChanges(request) && !(sensitiveView && sensitiveManage)) denied()
    const data = normalized(request)
    const now = new Date()
    const from = request.validFrom ? new Date(request.validFrom) : now
    const until = request.validUntil ? new Date(request.validUntil) : null
    validatePeriod(from, until, true)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx: Tx) => {
        await endpoints(tx, actor, request.sourcePartyId, request.targetPartyId,
          sensitiveView, sensitiveManage, true)
        await noReciprocalDuplicate(tx, actor.tenantId, request.sourcePartyId,
          request.targetPartyId, request.relationshipType)
        await noHierarchyCycle(tx, actor.tenantId, request.sourcePartyId,
          request.targetPartyId, request.relationshipType)
        const row = await tx.partyRelationship.create({
          data: {
            tenantId: actor.tenantId, sourcePartyId: request.sourcePartyId,
            targetPartyId: request.targetPartyId, relationshipType: request.relationshipType,
            relationshipCode: data.relationshipCode as string | null | undefined,
            description: data.description as string | null | undefined,
            internalNotes: data.internalNotes as string | null | undefined,
            sourceReference: data.sourceReference as string | null | undefined,
            supportingDocumentReference: data.supportingDocumentReference as string | null | undefined,
            validFrom: from, validUntil: until,
            status: 'ACTIVE', createdById: actor.userId, updatedById: actor.userId
          }, select
        })
        await appendPartyDataAudit(tx, actor, {
          actionCode: 'PARTY_RELATIONSHIP_CREATE', resourceType: 'PARTY_RELATIONSHIP',
          before: null, after: row, partyId: request.sourcePartyId,
          changedFields: ['sourcePartyId', 'targetPartyId', 'relationshipType', 'status', ...Object.keys(data)]
        })
        return asRecord(row, sensitiveView)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapFailure(error) }
  }

  async update(context: RpcContext, request: UpdatePartyRelationshipRequest): Promise<PartyRelationshipRecord> {
    if (!isUpdatePartyRelationshipRequest(request)) invalid()
    const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.MANAGE)
    const sensitiveView = await optionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    const sensitiveManage = await optionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_MANAGE)
    if (sensitiveChanges(request.changes) && !(sensitiveView && sensitiveManage)) denied()
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx: Tx) => {
        const row = await findRelationship(tx, actor, request.partyId, request.relationshipId)
        if (row.version !== request.version) conflict()
        if (row.status === 'ENDED' || row.status === 'REVOKED') denied()
        await endpoints(tx, actor, row.sourcePartyId, row.targetPartyId,
          sensitiveView, sensitiveManage, false)
        const changes = normalized(request.changes)
        const from = request.changes.validFrom ? new Date(request.changes.validFrom) : row.validFrom
        const until = Object.hasOwn(request.changes, 'validUntil')
          ? (request.changes.validUntil ? new Date(request.changes.validUntil) : null) : row.validUntil
        validatePeriod(from, until, row.status === 'ACTIVE')
        const result = await tx.partyRelationship.updateMany({
          where: { id: row.id, tenantId: actor.tenantId, version: request.version,
            status: { in: ['ACTIVE', 'SUSPENDED'] } },
          data: {
            ...changes, updatedById: actor.userId, version: { increment: 1 },
            ...(['description', 'sourceReference', 'supportingDocumentReference', 'validFrom', 'validUntil']
              .some((key) => Object.hasOwn(request.changes, key))
              ? { isVerified: false, verifiedAt: null } : {})
          }
        })
        if (result.count !== 1) conflict()
        const after = await findRelationship(tx, actor, request.partyId, row.id)
        await appendPartyDataAudit(tx, actor, {
          actionCode: 'PARTY_RELATIONSHIP_UPDATE', resourceType: 'PARTY_RELATIONSHIP',
          before: row, after, partyId: row.sourcePartyId,
          changedFields: Object.keys(changes)
        })
        return asRecord(after, sensitiveView)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapFailure(error) }
  }

  async changeStatus(context: RpcContext, request: ChangePartyRelationshipStatusRequest): Promise<PartyRelationshipRecord> {
    if (!isChangePartyRelationshipStatusRequest(request)) invalid()
    const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.MANAGE)
    const sensitiveView = await optionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    const sensitiveManage = await optionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_MANAGE)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx: Tx) => {
        const row = await findRelationship(tx, actor, request.partyId, request.relationshipId)
        if (row.version !== request.version) conflict()
        if (!transitions[row.status].includes(request.status)) invalid()
        await endpoints(tx, actor, row.sourcePartyId, row.targetPartyId,
          sensitiveView, sensitiveManage, request.status === 'ACTIVE')
        if (request.status === 'ACTIVE') validatePeriod(row.validFrom, row.validUntil, true)
        const now = new Date()
        const result = await tx.partyRelationship.updateMany({
          where: { id: row.id, tenantId: actor.tenantId, version: request.version, status: row.status },
          data: {
            status: request.status, updatedById: actor.userId, version: { increment: 1 },
            ...(request.status === 'ACTIVE' ? { suspendedAt: null } : {}),
            ...(request.status === 'SUSPENDED' ? { suspendedAt: now } : {}),
            ...(request.status === 'ENDED' ? { endedAt: now } : {}),
            ...(request.status === 'REVOKED' ? { revokedAt: now } : {})
          }
        })
        if (result.count !== 1) conflict()
        const after = await findRelationship(tx, actor, request.partyId, row.id)
        await appendPartyDataAudit(tx, actor, {
          actionCode: 'PARTY_RELATIONSHIP_STATUS_CHANGE', resourceType: 'PARTY_RELATIONSHIP',
          before: row, after, partyId: row.sourcePartyId,
          changedFields: ['status']
        })
        return asRecord(after, sensitiveView)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapFailure(error) }
  }
}
export const partyRelationshipsService = new PartyRelationshipsService()
