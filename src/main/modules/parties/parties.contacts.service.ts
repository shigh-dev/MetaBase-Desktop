import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import {
  isPartyContactListRequest,
  isCreatePartyContactRequest,
  isUpdatePartyContactRequest,
  isChangePartyContactStatusRequest,
  normalizePartyContactValue
} from '../../../shared/contracts/party-contacts'
import type {
  PartyContactFields,
  PartyContactRecord,
  PartyContactListRequest,
  PartyContactListResult,
  CreatePartyContactRequest,
  UpdatePartyContactRequest,
  ChangePartyContactStatusRequest,
  PartyContactStatus,
  PartyContactType
} from '../../../shared/contracts/party-contacts'
import { PARTIES_PERMISSIONS, authorizePartiesOperation } from './parties.permissions'
import type { PartiesActor } from './parties.permissions'
import { appendPartyDataAudit } from './parties.lifecycle.audit'

type Tx = Prisma.TransactionClient

const contactSelect = {
  id: true,
  tenantId: true,
  partyId: true,
  contactType: true,
  status: true,
  verificationStatus: true,
  label: true,
  value: true,
  contactPersonName: true,
  department: true,
  extensionNumber: true,
  isPrimary: true,
  isPreferred: true,
  isBillingContact: true,
  isSalesContact: true,
  isPurchasingContact: true,
  privacyLevel: true,
  sortOrder: true,
  version: true,
  verifiedAt: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true
} as const satisfies Prisma.PartyContactSelect

type ContactRow = Prisma.PartyContactGetPayload<{ select: typeof contactSelect }>

type PartyScope = {
  readonly id: string
  readonly status: string
  readonly privacyLevel: string
  readonly isSensitive: boolean
  readonly isSystemProtected: boolean
}

const allowedStatus: Record<PartyContactStatus, readonly PartyContactStatus[]> = {
  ACTIVE: ['INACTIVE', 'ARCHIVED'],
  INACTIVE: ['ACTIVE', 'ARCHIVED'],
  ARCHIVED: []
}

function invalid(): never {
  throw new RpcFault('INVALID_PAYLOAD')
}

function denied(): never {
  throw new RpcFault('ACCESS_DENIED')
}

function notFound(): never {
  throw new RpcFault('INVALID_REQUEST')
}

function conflict(): never {
  throw new RpcFault('CONFLICT')
}

function privateParty(parent: PartyScope): boolean {
  return parent.privacyLevel !== 'TENANT' || parent.isSensitive
}

function toRecord(contact: ContactRow): PartyContactRecord {
  return {
    id: contact.id,
    tenantId: contact.tenantId,
    partyId: contact.partyId,
    contactType: contact.contactType,
    status: contact.status,
    verificationStatus: contact.verificationStatus,
    label: contact.label,
    value: contact.value,
    contactPersonName: contact.contactPersonName,
    department: contact.department,
    extensionNumber: contact.extensionNumber,
    isPrimary: contact.isPrimary,
    isPreferred: contact.isPreferred,
    isBillingContact: contact.isBillingContact,
    isSalesContact: contact.isSalesContact,
    isPurchasingContact: contact.isPurchasingContact,
    privacyLevel: contact.privacyLevel,
    sortOrder: contact.sortOrder,
    version: contact.version,
    verifiedAt: contact.verifiedAt?.toISOString() ?? null,
    archivedAt: contact.archivedAt?.toISOString() ?? null,
    createdAt: contact.createdAt.toISOString(),
    updatedAt: contact.updatedAt.toISOString()
  }
}

function normalizeFields(fields: Partial<PartyContactFields>): Partial<PartyContactFields> {
  const normalized: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(fields)) {
    if (key === 'value' && typeof value === 'string') {
      normalized[key] = value.normalize('NFKC').trim()
    } else if (['label', 'contactPersonName', 'department', 'extensionNumber'].includes(key)) {
      normalized[key] = typeof value === 'string' ? value.normalize('NFKC').trim() || null : value
    } else {
      normalized[key] = value
    }
  }
  return normalized as Partial<PartyContactFields>
}

function mapFailure(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') conflict()
    if (error.code === 'P2034') throw new RpcFault('BUSY')
    if (error.code === 'P2003') invalid()
    if (error.code === 'P2025') notFound()
  }
  throw error
}

async function hasOptionalPermission(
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

async function findParent(
  db: Tx,
  tenantId: string,
  partyId: string
): Promise<PartyScope> {
  const parent = await db.party.findFirst({
    where: { tenantId, id: partyId },
    select: {
      id: true, status: true, privacyLevel: true,
      isSensitive: true, isSystemProtected: true
    }
  })
  if (!parent) notFound()
  return parent
}

function assertVisibleParent(parent: PartyScope, sensitive: boolean): void {
  if (privateParty(parent) && !sensitive) denied()
}

function assertWritableParent(parent: PartyScope): void {
  if (parent.isSystemProtected || ['BLOCKED', 'MERGED', 'ARCHIVED'].includes(parent.status)) {
    denied()
  }
}

async function findContact(
  tx: Tx,
  actor: PartiesActor,
  partyId: string,
  contactId: string
): Promise<ContactRow> {
  const row = await tx.partyContact.findFirst({
    where: { tenantId: actor.tenantId, partyId, id: contactId },
    select: contactSelect
  })
  if (!row) notFound()
  return row
}

async function resetOtherDefaults(
  tx: Tx,
  actor: PartiesActor,
  sensitiveManage: boolean,
  contactId: string,
  partyId: string,
  type: PartyContactType,
  primary: boolean,
  preferred: boolean,
  sensitiveRead: boolean
): Promise<void> {
  if (!primary && !preferred) return

  const conditions: Prisma.PartyContactWhereInput[] = []
  if (primary) conditions.push({ contactType: type, isPrimary: true })
  if (preferred) conditions.push({ isPreferred: true })

  const candidates = await tx.partyContact.findMany({
    where: {
      tenantId: actor.tenantId,
      partyId,
      id: { not: contactId },
      status: 'ACTIVE',
      OR: conditions
    },
    select: { id: true, tenantId: true, version: true, status: true,
      contactType: true, privacyLevel: true, isPrimary: true, isPreferred: true }
  })

  if (candidates.some((row) => row.privacyLevel !== 'TENANT')) {
    if (!sensitiveRead) denied()
    if (!sensitiveManage) denied()
  }

  for (const row of candidates) {
    const unsetPrimary = primary && row.isPrimary && row.contactType === type
    const unsetPreferred = preferred && row.isPreferred
    const cleared = await tx.partyContact.updateMany({
      where: { id: row.id, partyId, tenantId: actor.tenantId, status: 'ACTIVE', version: row.version },
      data: {
        ...(unsetPrimary ? { isPrimary: false } : {}),
        ...(unsetPreferred ? { isPreferred: false } : {}),
        updatedById: actor.userId,
        version: { increment: 1 }
      }
    })
    if (cleared.count !== 1) conflict()
    const after = await findContact(tx, actor, partyId, row.id)
    await appendPartyDataAudit(tx, actor, {
      actionCode: 'PARTY_CONTACT_DEFAULT_CLEARED', resourceType: 'PARTY_CONTACT',
      before: row, after, partyId,
      changedFields: [...(unsetPrimary ? ['isPrimary'] : []),
        ...(unsetPreferred ? ['isPreferred'] : [])]
    })
  }
}

export class PartyContactsService {
  async list(context: RpcContext, request: PartyContactListRequest): Promise<PartyContactListResult> {
    if (!isPartyContactListRequest(request)) invalid()
    const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.VIEW)
    const sensitiveRead = await hasOptionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    const db = await connectDatabase()
    const parent = await db.party.findFirst({
      where: { id: request.partyId, tenantId: actor.tenantId },
      select: {
        id: true, status: true, privacyLevel: true,
        isSensitive: true, isSystemProtected: true
      }
    })
    if (!parent) notFound()
    assertVisibleParent(parent, sensitiveRead)

    const where: Prisma.PartyContactWhereInput = {
      tenantId: actor.tenantId,
      partyId: request.partyId,
      ...(!sensitiveRead ? { privacyLevel: 'TENANT' as const } : {}),
      ...(request.status && request.status !== 'ALL' ? { status: request.status } : {})
    }

    const [items, total] = await Promise.all([
      db.partyContact.findMany({
        where,
        select: contactSelect,
        orderBy: [
          { isPrimary: 'desc' }, { isPreferred: 'desc' },
          { sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }
        ],
        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),
      db.partyContact.count({ where })
    ])

    return { items: items.map(toRecord), total, page: request.page, pageSize: request.pageSize }
  }

  async create(context: RpcContext, request: CreatePartyContactRequest): Promise<PartyContactRecord> {
    if (!isCreatePartyContactRequest(request)) invalid()
    const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.MANAGE)
    const sensitiveRead = await hasOptionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    const fields = normalizeFields(request)
    const canonical = normalizePartyContactValue(request.contactType, request.value)
    if (canonical === null) invalid()

    const sensitiveManage = await hasOptionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_MANAGE)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx: Tx) => {
        const parent = await findParent(tx, actor.tenantId, request.partyId)
        assertVisibleParent(parent, sensitiveRead)
        assertWritableParent(parent)
        if (privateParty(parent) || (fields.privacyLevel ?? 'TENANT') !== 'TENANT') {
          if (!sensitiveManage) denied()
          if (!sensitiveRead) denied()
        }

        const created = await tx.partyContact.create({
          data: {
            ...fields,
            tenantId: actor.tenantId,
            partyId: request.partyId,
            contactType: request.contactType,
            value: fields.value as string,
            normalizedValue: canonical,
            status: 'ACTIVE',
            createdById: actor.userId,
            updatedById: actor.userId
          },
          select: contactSelect
        })

        await resetOtherDefaults(
          tx, actor, sensitiveManage, created.id, request.partyId, created.contactType,
          created.isPrimary, created.isPreferred, sensitiveRead
        )
        await appendPartyDataAudit(tx, actor, {
          actionCode: 'PARTY_CONTACT_CREATE', resourceType: 'PARTY_CONTACT',
          before: null, after: created, partyId: request.partyId,
          changedFields: ['contactType', 'value', 'status', ...Object.keys(fields)]
        })
        return toRecord(created)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) {
      return mapFailure(error)
    }
  }

  async update(context: RpcContext, request: UpdatePartyContactRequest): Promise<PartyContactRecord> {
    if (!isUpdatePartyContactRequest(request)) invalid()
    const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.MANAGE)
    const sensitiveRead = await hasOptionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    const changes = normalizeFields(request.changes)
    const sensitiveManage = await hasOptionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_MANAGE)
    const db = await connectDatabase()

    try {
      return await db.$transaction(async (tx: Tx) => {
        const parent = await findParent(tx, actor.tenantId, request.partyId)
        assertVisibleParent(parent, sensitiveRead)
        assertWritableParent(parent)
        const current = await findContact(tx, actor, request.partyId, request.contactId)
        if (current.version !== request.version) conflict()
        if (current.status === 'ARCHIVED') denied()
        const privacy = changes.privacyLevel ?? current.privacyLevel
        if (privateParty(parent) || current.privacyLevel !== 'TENANT' || privacy !== 'TENANT') {
          if (!sensitiveRead) denied()
          if (!sensitiveManage) denied()
        }

        const type = changes.contactType ?? current.contactType
        const value = changes.value ?? current.value
        const canonical = normalizePartyContactValue(type, value)
        if (canonical === null) invalid()
        const primary = changes.isPrimary ?? current.isPrimary
        const preferred = changes.isPreferred ?? current.isPreferred
        if (current.status !== 'ACTIVE' && (primary || preferred)) invalid()
        const identityChanged = type !== current.contactType || value !== current.value

        const updated = await tx.partyContact.updateMany({
          where: {
            id: request.contactId, partyId: request.partyId,
            tenantId: actor.tenantId, version: request.version
          },
          data: {
            ...changes,
            normalizedValue: canonical,
            ...(identityChanged ? {
              verificationStatus: 'UNVERIFIED',
              verificationRequestedAt: null,
              verificationExpiresAt: null,
              verifiedAt: null,
              verificationRevokedAt: null
            } : {}),
            updatedById: actor.userId,
            version: { increment: 1 }
          }
        })
        if (updated.count !== 1) conflict()

        await resetOtherDefaults(
          tx, actor, sensitiveManage, request.contactId, request.partyId,
          type, primary, preferred, sensitiveRead
        )
        const after = await findContact(tx, actor, request.partyId, request.contactId)
        await appendPartyDataAudit(tx, actor, {
          actionCode: 'PARTY_CONTACT_UPDATE', resourceType: 'PARTY_CONTACT',
          before: current, after, partyId: request.partyId,
          changedFields: [...Object.keys(changes),
            ...(identityChanged ? ['verificationStatus', 'verifiedAt'] : [])]
        })
        return toRecord(after)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) {
      return mapFailure(error)
    }
  }

  async changeStatus(
    context: RpcContext,
    request: ChangePartyContactStatusRequest
  ): Promise<PartyContactRecord> {
    if (!isChangePartyContactStatusRequest(request)) invalid()
    const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.MANAGE)
    const sensitiveRead = await hasOptionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    const sensitiveManage = await hasOptionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_MANAGE)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx: Tx) => {
        const parent = await findParent(tx, actor.tenantId, request.partyId)
        assertVisibleParent(parent, sensitiveRead)
        assertWritableParent(parent)
        const current = await findContact(tx, actor, request.partyId, request.contactId)
        if (current.version !== request.version) conflict()
        if (current.privacyLevel !== 'TENANT' || privateParty(parent)) {
          if (!sensitiveRead) denied()
          if (!sensitiveManage) denied()
        }
        if (!allowedStatus[current.status].includes(request.status)) invalid()
        const changed = await tx.partyContact.updateMany({
          where: {
            id: request.contactId, partyId: request.partyId,
            tenantId: actor.tenantId, version: request.version
          },
          data: {
            status: request.status,
            ...(request.status === 'ARCHIVED' ? { archivedAt: new Date() } : {}),
            ...(request.status !== 'ACTIVE' ? { isPrimary: false, isPreferred: false } : {}),
            updatedById: actor.userId,
            version: { increment: 1 }
          }
        })
        if (changed.count !== 1) conflict()
        const after = await findContact(tx, actor, request.partyId, request.contactId)
        await appendPartyDataAudit(tx, actor, {
          actionCode: 'PARTY_CONTACT_STATUS_CHANGE', resourceType: 'PARTY_CONTACT',
          before: current, after, partyId: request.partyId,
          changedFields: ['status', ...(request.status !== 'ACTIVE' ? ['isPrimary', 'isPreferred'] : []),
            ...(request.status === 'ARCHIVED' ? ['archivedAt'] : [])]
        })
        return toRecord(after)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) {
      return mapFailure(error)
    }
  }
}

export const partyContactsService = new PartyContactsService()
