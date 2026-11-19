import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import {
  isPartyAddressListRequest,
  isCreatePartyAddressRequest,
  isUpdatePartyAddressRequest,
  isChangePartyAddressStatusRequest
} from '../../../shared/contracts/party-addresses'
import type {
  PartyAddressFields,
  PartyAddressRecord,
  PartyAddressListRequest,
  PartyAddressListResult,
  CreatePartyAddressRequest,
  UpdatePartyAddressRequest,
  ChangePartyAddressStatusRequest,
  PartyAddressStatus
} from '../../../shared/contracts/party-addresses'
import { PARTIES_PERMISSIONS, authorizePartiesOperation } from './parties.permissions'
import type { PartiesActor } from './parties.permissions'
import { appendPartyDataAudit } from './parties.lifecycle.audit'

type Tx = Prisma.TransactionClient

const addressSelect = {
  id: true, tenantId: true, partyId: true, addressType: true, status: true,
  label: true, recipientName: true, organizationName: true, contactPersonName: true,
  contactPhone: true, addressLine1: true, addressLine2: true, landmark: true,
  district: true, city: true, province: true, stateOrRegion: true,
  postalCode: true, countryCode: true, latitudeE7: true, longitudeE7: true,
  deliveryInstructions: true, internalNotes: true, isPrimary: true,
  isDefaultBilling: true, isDefaultShipping: true, isVerified: true,
  privacyLevel: true, verifiedAt: true, sortOrder: true, version: true,
  createdAt: true, updatedAt: true, archivedAt: true
} as const satisfies Prisma.PartyAddressSelect

type AddressRow = Prisma.PartyAddressGetPayload<{ select: typeof addressSelect }>
type Parent = {
  readonly id: string
  readonly status: string
  readonly privacyLevel: string
  readonly isSensitive: boolean
  readonly isSystemProtected: boolean
}

const allowedStatus: Record<PartyAddressStatus, readonly PartyAddressStatus[]> = {
  ACTIVE: ['INACTIVE', 'ARCHIVED'],
  INACTIVE: ['ACTIVE', 'ARCHIVED'],
  ARCHIVED: []
}
const textFields = [
  'label', 'recipientName', 'organizationName', 'contactPersonName',
  'contactPhone', 'addressLine2', 'landmark', 'district', 'city',
  'province', 'stateOrRegion', 'postalCode', 'deliveryInstructions', 'internalNotes'
] as const
const verifiedIdentityFields = [
  'addressLine1', 'addressLine2', 'landmark', 'district', 'city',
  'province', 'stateOrRegion', 'postalCode', 'countryCode',
  'latitudeE7', 'longitudeE7'
] as const

function invalid(): never { throw new RpcFault('INVALID_PAYLOAD') }
function denied(): never { throw new RpcFault('ACCESS_DENIED') }
function missing(): never { throw new RpcFault('INVALID_REQUEST') }
function conflict(): never { throw new RpcFault('CONFLICT') }

function privateParent(value: Parent): boolean {
  return value.privacyLevel !== 'TENANT' || value.isSensitive
}
function visibleParent(value: Parent, sensitiveRead: boolean): void {
  if (privateParent(value) && !sensitiveRead) denied()
}
function writableParent(value: Parent): void {
  if (value.isSystemProtected || ['BLOCKED', 'MERGED', 'ARCHIVED'].includes(value.status)) denied()
}
function toRecord(row: AddressRow, sensitiveRead: boolean): PartyAddressRecord {
  return {
    id: row.id, tenantId: row.tenantId, partyId: row.partyId,
    addressType: row.addressType, status: row.status, label: row.label,
    recipientName: row.recipientName, organizationName: row.organizationName,
    contactPersonName: row.contactPersonName, contactPhone: row.contactPhone,
    addressLine1: row.addressLine1, addressLine2: row.addressLine2,
    landmark: row.landmark, district: row.district, city: row.city,
    province: row.province, stateOrRegion: row.stateOrRegion,
    postalCode: row.postalCode, countryCode: row.countryCode,
    latitudeE7: row.latitudeE7, longitudeE7: row.longitudeE7,
    deliveryInstructions: row.deliveryInstructions,
    internalNotes: sensitiveRead ? row.internalNotes : null,
    isPrimary: row.isPrimary, isDefaultBilling: row.isDefaultBilling,
    isDefaultShipping: row.isDefaultShipping, isVerified: row.isVerified,
    verifiedAt: row.verifiedAt?.toISOString() ?? null,
    privacyLevel: row.privacyLevel, sortOrder: row.sortOrder,
    version: row.version, archivedAt: row.archivedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString()
  }
}
function normalizeFields(fields: Partial<PartyAddressFields>): Partial<PartyAddressFields> {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(fields)) {
    if (typeof value === 'string' && textFields.some((field) => field === key)) {
      result[key] = value.normalize('NFKC').trim() || null
    } else if (key === 'addressLine1' && typeof value === 'string') {
      result[key] = value.normalize('NFKC').trim()
    } else {
      result[key] = value
    }
  }
  return result as Partial<PartyAddressFields>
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
  code: typeof PARTIES_PERMISSIONS.SENSITIVE_VIEW | typeof PARTIES_PERMISSIONS.SENSITIVE_MANAGE
): Promise<boolean> {
  try {
    await authorizePartiesOperation(context, code)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}
async function parentOf(tx: Tx, tenantId: string, partyId: string): Promise<Parent> {
  const parent = await tx.party.findFirst({
    where: { tenantId, id: partyId },
    select: { id: true, status: true, privacyLevel: true, isSensitive: true, isSystemProtected: true }
  })
  if (!parent) missing()
  return parent
}
async function addressOf(tx: Tx, actor: PartiesActor, partyId: string, addressId: string): Promise<AddressRow> {
  const address = await tx.partyAddress.findFirst({
    where: { tenantId: actor.tenantId, partyId, id: addressId },
    select: addressSelect
  })
  if (!address) missing()
  return address
}
function validateCoordinates(latitudeE7: number | null, longitudeE7: number | null): void {
  if ((latitudeE7 === null) !== (longitudeE7 === null)) invalid()
}
function flags(row: Pick<AddressRow, 'isPrimary' | 'isDefaultBilling' | 'isDefaultShipping'>): boolean {
  return row.isPrimary || row.isDefaultBilling || row.isDefaultShipping
}
async function clearOtherDefaults(
  tx: Tx, actor: PartiesActor, partyId: string,
  address: Pick<AddressRow, 'id' | 'isPrimary' | 'isDefaultBilling' | 'isDefaultShipping'>,
  sensitiveRead: boolean, sensitiveManage: boolean
): Promise<void> {
  if (!flags(address)) return
  const conditions: Prisma.PartyAddressWhereInput[] = []
  if (address.isPrimary) conditions.push({ isPrimary: true })
  if (address.isDefaultBilling) conditions.push({ isDefaultBilling: true })
  if (address.isDefaultShipping) conditions.push({ isDefaultShipping: true })
  const others = await tx.partyAddress.findMany({
    where: { tenantId: actor.tenantId, partyId, id: { not: address.id }, status: 'ACTIVE', OR: conditions },
    select: { id: true, tenantId: true, version: true, status: true, privacyLevel: true,
      isPrimary: true, isDefaultBilling: true, isDefaultShipping: true }
  })
  if (others.some((row) => row.privacyLevel !== 'TENANT') && !(sensitiveRead && sensitiveManage)) denied()
  for (const row of others) {
    const cleared = await tx.partyAddress.updateMany({
      where: { id: row.id, tenantId: actor.tenantId, partyId, status: 'ACTIVE', version: row.version },
      data: {
        ...(address.isPrimary && row.isPrimary ? { isPrimary: false } : {}),
        ...(address.isDefaultBilling && row.isDefaultBilling ? { isDefaultBilling: false } : {}),
        ...(address.isDefaultShipping && row.isDefaultShipping ? { isDefaultShipping: false } : {}),
        updatedById: actor.userId, version: { increment: 1 }
      }
    })
    if (cleared.count !== 1) conflict()
    const after = await addressOf(tx, actor, partyId, row.id)
    await appendPartyDataAudit(tx, actor, {
      actionCode: 'PARTY_ADDRESS_DEFAULT_CLEARED', resourceType: 'PARTY_ADDRESS',
      before: row, after, partyId,
      changedFields: [...(address.isPrimary && row.isPrimary ? ['isPrimary'] : []),
        ...(address.isDefaultBilling && row.isDefaultBilling ? ['isDefaultBilling'] : []),
        ...(address.isDefaultShipping && row.isDefaultShipping ? ['isDefaultShipping'] : [])]
    })
  }
}

export class PartyAddressesService {
  async list(context: RpcContext, request: PartyAddressListRequest): Promise<PartyAddressListResult> {
    if (!isPartyAddressListRequest(request)) invalid()
    const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.VIEW)
    const sensitiveRead = await optionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    const db = await connectDatabase()
    const parent = await parentOf(db, actor.tenantId, request.partyId)
    visibleParent(parent, sensitiveRead)
    const where: Prisma.PartyAddressWhereInput = {
      tenantId: actor.tenantId, partyId: request.partyId,
      ...(!sensitiveRead ? { privacyLevel: 'TENANT' as const } : {}),
      ...(request.status && request.status !== 'ALL' ? { status: request.status } : {})
    }
    const [items, total] = await Promise.all([
      db.partyAddress.findMany({
        where, select: addressSelect,
        orderBy: [
          { isPrimary: 'desc' }, { isDefaultBilling: 'desc' },
          { isDefaultShipping: 'desc' }, { sortOrder: 'asc' },
          { createdAt: 'asc' }, { id: 'asc' }
        ],
        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),
      db.partyAddress.count({ where })
    ])
    return { items: items.map((row) => toRecord(row, sensitiveRead)), total, page: request.page, pageSize: request.pageSize }
  }

  async create(context: RpcContext, request: CreatePartyAddressRequest): Promise<PartyAddressRecord> {
    if (!isCreatePartyAddressRequest(request)) invalid()
    const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.MANAGE)
    const sensitiveRead = await optionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    const sensitiveManage = await optionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_MANAGE)
    const fields = normalizeFields(request)
    if (fields.internalNotes !== undefined && fields.internalNotes !== null && fields.internalNotes !== '' &&
        !(sensitiveRead && sensitiveManage)) denied()
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx: Tx) => {
        const parent = await parentOf(tx, actor.tenantId, request.partyId)
        visibleParent(parent, sensitiveRead)
        writableParent(parent)
        if ((privateParent(parent) || (fields.privacyLevel ?? 'TENANT') !== 'TENANT') &&
            !(sensitiveRead && sensitiveManage)) denied()
        const created = await tx.partyAddress.create({
          data: {
            ...fields,
            tenantId: actor.tenantId, partyId: request.partyId,
            addressType: request.addressType, addressLine1: fields.addressLine1 as string,
            countryCode: request.countryCode, status: 'ACTIVE',
            createdById: actor.userId, updatedById: actor.userId
          },
          select: addressSelect
        })
        await clearOtherDefaults(tx, actor, request.partyId, created, sensitiveRead, sensitiveManage)
        await appendPartyDataAudit(tx, actor, {
          actionCode: 'PARTY_ADDRESS_CREATE', resourceType: 'PARTY_ADDRESS',
          before: null, after: created, partyId: request.partyId,
          changedFields: ['addressType', 'addressLine1', 'countryCode', 'status', ...Object.keys(fields)]
        })
        return toRecord(created, sensitiveRead)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapFailure(error) }
  }

  async update(context: RpcContext, request: UpdatePartyAddressRequest): Promise<PartyAddressRecord> {
    if (!isUpdatePartyAddressRequest(request)) invalid()
    const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.MANAGE)
    const sensitiveRead = await optionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    const sensitiveManage = await optionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_MANAGE)
    const changes = normalizeFields(request.changes)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx: Tx) => {
        const parent = await parentOf(tx, actor.tenantId, request.partyId)
        visibleParent(parent, sensitiveRead)
        writableParent(parent)
        const current = await addressOf(tx, actor, request.partyId, request.addressId)
        if (current.version !== request.version) conflict()
        if (current.status === 'ARCHIVED') denied()
        const nextPrivacy = changes.privacyLevel ?? current.privacyLevel
        if ((privateParent(parent) || current.privacyLevel !== 'TENANT' || nextPrivacy !== 'TENANT') &&
            !(sensitiveRead && sensitiveManage)) denied()
        if (Object.hasOwn(changes, 'internalNotes') && !(sensitiveRead && sensitiveManage)) denied()
        const nextLatitude = changes.latitudeE7 === undefined ? current.latitudeE7 : changes.latitudeE7
        const nextLongitude = changes.longitudeE7 === undefined ? current.longitudeE7 : changes.longitudeE7
        validateCoordinates(nextLatitude, nextLongitude)
        const nextFlags = {
          isPrimary: changes.isPrimary ?? current.isPrimary,
          isDefaultBilling: changes.isDefaultBilling ?? current.isDefaultBilling,
          isDefaultShipping: changes.isDefaultShipping ?? current.isDefaultShipping
        }
        if (current.status !== 'ACTIVE' && flags(nextFlags)) invalid()
        const identityChanged = verifiedIdentityFields.some((key) =>
          Object.hasOwn(changes, key) && changes[key] !== current[key]
        )
        const result = await tx.partyAddress.updateMany({
          where: { id: request.addressId, partyId: request.partyId, tenantId: actor.tenantId, version: request.version },
          data: {
            ...changes,
            ...(identityChanged ? { isVerified: false, verifiedAt: null } : {}),
            updatedById: actor.userId, version: { increment: 1 }
          }
        })
        if (result.count !== 1) conflict()
        const updated = await addressOf(tx, actor, request.partyId, request.addressId)
        await clearOtherDefaults(tx, actor, request.partyId, updated, sensitiveRead, sensitiveManage)
        await appendPartyDataAudit(tx, actor, {
          actionCode: 'PARTY_ADDRESS_UPDATE', resourceType: 'PARTY_ADDRESS',
          before: current, after: updated, partyId: request.partyId,
          changedFields: [...Object.keys(changes), ...(identityChanged ? ['isVerified', 'verifiedAt'] : [])]
        })
        return toRecord(updated, sensitiveRead)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapFailure(error) }
  }

  async changeStatus(context: RpcContext, request: ChangePartyAddressStatusRequest): Promise<PartyAddressRecord> {
    if (!isChangePartyAddressStatusRequest(request)) invalid()
    const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.MANAGE)
    const sensitiveRead = await optionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    const sensitiveManage = await optionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_MANAGE)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx: Tx) => {
        const parent = await parentOf(tx, actor.tenantId, request.partyId)
        visibleParent(parent, sensitiveRead)
        writableParent(parent)
        const current = await addressOf(tx, actor, request.partyId, request.addressId)
        if (current.version !== request.version) conflict()
        if ((privateParent(parent) || current.privacyLevel !== 'TENANT') &&
            !(sensitiveRead && sensitiveManage)) denied()
        if (!allowedStatus[current.status].includes(request.status)) invalid()
        const change = await tx.partyAddress.updateMany({
          where: { id: current.id, tenantId: actor.tenantId, partyId: request.partyId, version: request.version },
          data: {
            status: request.status,
            ...(request.status === 'ARCHIVED' ? { archivedAt: new Date() } : {}),
            ...(request.status !== 'ACTIVE' ? {
              isPrimary: false, isDefaultBilling: false, isDefaultShipping: false
            } : {}),
            updatedById: actor.userId, version: { increment: 1 }
          }
        })
        if (change.count !== 1) conflict()
        const after = await addressOf(tx, actor, request.partyId, request.addressId)
        await appendPartyDataAudit(tx, actor, {
          actionCode: 'PARTY_ADDRESS_STATUS_CHANGE', resourceType: 'PARTY_ADDRESS',
          before: current, after, partyId: request.partyId,
          changedFields: ['status', ...(request.status !== 'ACTIVE'
            ? ['isPrimary', 'isDefaultBilling', 'isDefaultShipping'] : []),
            ...(request.status === 'ARCHIVED' ? ['archivedAt'] : [])]
        })
        return toRecord(after, sensitiveRead)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapFailure(error) }
  }
}

export const partyAddressesService = new PartyAddressesService()
