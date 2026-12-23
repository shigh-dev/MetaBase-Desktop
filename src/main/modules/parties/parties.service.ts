// src/main/modules/parties/parties.service.ts

import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'

import {
  PARTY_SENSITIVE_FIELDS,
  PARTY_CORE_FIELDS,
  isPartyListRequest,
  isPartyIdRequest,
  isCreatePartyRequest,
  isUpdatePartyRequest,
  isPartyStatusRequest,
  normalizePartyDigits,
  normalizePartyRegistrationPhone
} from '../../../shared/contracts/parties'

import type {
  CreatePartyRequest,
  PartyCoreFields,
  PartyIdRequest,
  PartyListRequest,
  PartyListResult,
  PartyRecord,
  PartyStatus,
  PartyOperationalStatus,
  PartyType,
  UpdatePartyRequest,
  PartyStatusRequest
} from '../../../shared/contracts/parties'

import { authorizePartiesOperation, PARTIES_PERMISSIONS } from './parties.permissions'

import type { PartiesActor } from './parties.permissions'

import { appendPartyDataAudit } from './parties.lifecycle.audit'
import { authorizePartyOpening, requirePartyOpeningScope } from '../accounting/accounting.party-opening.setup'
import { openingHash, replayPartyOpening, postPartyOpeningBatch } from './parties.opening.posting'

type Tx = Prisma.TransactionClient

const partySelect = {
  id: true,
  tenantId: true,
  code: true,
  type: true,
  status: true,
  verificationStatus: true,
  privacyLevel: true,
  isSensitive: true,
  isSystemProtected: true,
  displayName: true,
  legalName: true,
  tradingName: true,
  shortName: true,
  firstName: true,
  middleName: true,
  lastName: true,
  preferredName: true,
  organizationRegistrationNumber: true,
  taxIdentificationNumber: true,
  organizationType: true,
  countryCode: true,
  preferredLocale: true,
  preferredCurrencyCode: true,
  description: true,
  internalNotes: true,
  externalReference: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  activatedAt: true,
  suspendedAt: true,
  blockedAt: true,
  archivedAt: true,

  roles: {
    where: {
      status: 'ACTIVE',
      archivedAt: null
    },
    select: {
      roleType: true
    },
    orderBy: {
      roleType: 'asc'
    },
  },

  _count: { select: { roles: { where: { roleType: 'CUSTOMER' } } } },

  contacts: {
    where: {
      status: 'ACTIVE',
      archivedAt: null,
      privacyLevel: 'TENANT',
      contactType: {
        in: ['MOBILE', 'PHONE']
      }
    },
    select: {
      value: true
    },
    orderBy: [{ isPrimary: 'desc' }, { isPreferred: 'desc' }, { sortOrder: 'asc' }, { id: 'asc' }],
    take: 1
  }
} as const satisfies Prisma.PartySelect

type PartyRow = Prisma.PartyGetPayload<{
  select: typeof partySelect
}>

const transitions: Record<PartyStatus, readonly PartyOperationalStatus[]> = {
  DRAFT: ['ACTIVE', 'INACTIVE'],
  ACTIVE: ['ON_HOLD', 'BLOCKED', 'INACTIVE'],
  ON_HOLD: ['ACTIVE', 'BLOCKED', 'INACTIVE'],
  BLOCKED: ['ON_HOLD', 'INACTIVE'],
  INACTIVE: ['ACTIVE'],
  MERGED: [],
  ARCHIVED: []
}

const personOnly = ['firstName', 'middleName', 'lastName', 'preferredName'] as const

const organizationOnly = [
  'tradingName',
  'organizationRegistrationNumber',
  'organizationType'
] as const

function invalid(): never {
  throw new RpcFault('INVALID_PAYLOAD')
}

function notFound(): never {
  throw new RpcFault('INVALID_REQUEST')
}

function conflict(): never {
  throw new RpcFault('CONFLICT')
}

function denied(): never {
  throw new RpcFault('ACCESS_DENIED')
}

function isPrivate(value: { privacyLevel: string; isSensitive: boolean }): boolean {
  return value.privacyLevel !== 'TENANT' || value.isSensitive
}

function touchesPrivateFields(value: Partial<PartyCoreFields>): boolean {
  return PARTY_SENSITIVE_FIELDS.some((field) => Object.hasOwn(value, field))
}

function needsSensitiveWrite(
  current: {
    privacyLevel: string
    isSensitive: boolean
  } | null,
  changes: Partial<PartyCoreFields>
): boolean {
  return (
    (current !== null && isPrivate(current)) ||
    (changes.privacyLevel !== undefined && changes.privacyLevel !== 'TENANT') ||
    changes.isSensitive === true ||
    touchesPrivateFields(changes)
  )
}

function normalizeName(value: string): string {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim()
}

function normalizeFields(values: Partial<PartyCoreFields>): Partial<PartyCoreFields> {
  const normalized: Record<string, unknown> = {}

  for (const [key, value] of Object.entries(values)) {
    if (!PARTY_CORE_FIELDS.some((field) => field === key)) {
      continue
    }

    if (key === 'displayName') {
      normalized[key] = normalizeName(value as string)
    } else if (
      typeof value === 'string' &&
      key !== 'countryCode' &&
      key !== 'preferredCurrencyCode' &&
      key !== 'preferredLocale' &&
      key !== 'privacyLevel'
    ) {
      const text = value.normalize('NFKC').trim()
      normalized[key] = text.length > 0 ? text : null
    } else {
      normalized[key] = value
    }
  }

  return normalized as Partial<PartyCoreFields>
}

function checkType(type: PartyType, fields: Partial<PartyCoreFields>): void {
  if (type === 'PERSON' && organizationOnly.some((field) => fields[field] != null)) {
    invalid()
  }

  if (type === 'ORGANIZATION' && personOnly.some((field) => fields[field] != null)) {
    invalid()
  }
}

function toRecord(row: PartyRow, canReadSensitive: boolean): PartyRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    code: row.code,
    type: row.type,
    status: row.status,
    verificationStatus: row.verificationStatus,
    privacyLevel: row.privacyLevel,
    isSensitive: row.isSensitive,
    isSystemProtected: row.isSystemProtected,

    displayName: row.displayName,
    legalName: row.legalName,
    tradingName: row.tradingName,
    shortName: row.shortName,
    firstName: row.firstName,
    middleName: row.middleName,
    lastName: row.lastName,
    preferredName: row.preferredName,

    organizationRegistrationNumber: canReadSensitive ? row.organizationRegistrationNumber : null,

    taxIdentificationNumber: canReadSensitive ? row.taxIdentificationNumber : null,

    organizationType: row.organizationType,
    countryCode: row.countryCode,
    preferredLocale: row.preferredLocale,
    preferredCurrencyCode: row.preferredCurrencyCode,
    description: row.description,

    internalNotes: canReadSensitive ? row.internalNotes : null,

    externalReference: canReadSensitive ? row.externalReference : null,

    sensitiveDetailsVisible: canReadSensitive,

    activeRoles: row.roles.map((role) => role.roleType),
    hasCustomerRole: row._count.roles > 0,

    primaryPhone: row.contacts[0]?.value ?? null,

    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    activatedAt: row.activatedAt?.toISOString() ?? null,
    suspendedAt: row.suspendedAt?.toISOString() ?? null,
    blockedAt: row.blockedAt?.toISOString() ?? null,
    archivedAt: row.archivedAt?.toISOString() ?? null
  }
}

function mapFailure(error: unknown): never {
  if (error instanceof RpcFault) throw error

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2034') throw new RpcFault('BUSY')
    if (error.code === 'P2002') {
      conflict()
    }

    if (error.code === 'P2003') invalid()
    if (error.code === 'P2025') notFound()
  }

  throw error
}

async function optionalPermission(
  context: RpcContext,
  permission: typeof PARTIES_PERMISSIONS.SENSITIVE_VIEW | typeof PARTIES_PERMISSIONS.STATUS_MANAGE
): Promise<boolean> {
  try {
    await authorizePartiesOperation(context, permission)

    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') {
      return false
    }

    throw error
  }
}

async function ensureSensitiveWrite(context: RpcContext): Promise<void> {
  await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_MANAGE)
}

async function validateCurrency(tx: Tx, currencyCode: string | null | undefined): Promise<void> {
  if (!currencyCode) return

  const currency = await tx.currency.findUnique({
    where: {
      code: currencyCode
    },
    select: {
      status: true
    }
  })

  if (!currency || currency.status !== 'ACTIVE') {
    invalid()
  }
}

function allowedVisibility(canReadSensitive: boolean): Prisma.PartyWhereInput {
  return canReadSensitive
    ? {}
    : {
        privacyLevel: 'TENANT',
        isSensitive: false
      }
}

function checkSensitiveRead(row: PartyRow, canReadSensitive: boolean): void {
  if (isPrivate(row) && !canReadSensitive) {
    denied()
  }
}

async function findParty(tx: Tx, tenantId: string, partyId: string): Promise<PartyRow> {
  const party = await tx.party.findFirst({
    where: {
      tenantId,
      id: partyId
    },
    select: partySelect
  })

  if (!party) notFound()

  return party
}

async function allocatePartyCode(tx: Tx, tenantId: string): Promise<string> {
  const rows = await tx.$queryRaw<{ code: string }[]>`
    SELECT "code" AS code FROM "Party"
    WHERE "tenantId" = ${tenantId}
      AND substr("code", 1, 4) = 'PTY-'
      AND length("code") BETWEEN 5 AND 40
      AND instr("code", char(0)) = 0
      AND substr("code", 5) NOT GLOB '*[^0-9]*'
    ORDER BY length(ltrim(substr("code", 5), '0')) DESC,
      ltrim(substr("code", 5), '0') COLLATE BINARY DESC
    LIMIT 1
  `
  const highest = rows[0] ? BigInt(rows[0].code.slice(4)) : 0n
  const code = `PTY-${(highest + 1n).toString().padStart(6, '0')}`
  if (code.length > 40) conflict()

  return code
}

function assertWritable(
  actor: PartiesActor,
  current: PartyRow,
  version: number,
  sensitiveAuthorized: boolean,
  changes: Partial<PartyCoreFields>
): void {
  if (current.version !== version) {
    conflict()
  }

  if (
    current.isSystemProtected ||
    current.status === 'MERGED' ||
    current.status === 'ARCHIVED' ||
    current.status === 'BLOCKED'
  ) {
    invalid()
  }

  if (needsSensitiveWrite(current, changes) && !sensitiveAuthorized) {
    denied()
  }

  if (actor.tenantId !== current.tenantId) {
    denied()
  }
}

export class PartiesService {
  async list(context: RpcContext, request: PartyListRequest): Promise<PartyListResult> {
    if (!isPartyListRequest(request)) {
      invalid()
    }

    const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.VIEW)

    const canReadSensitive = await optionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)

    const search = request.search?.trim() ?? ''

    const phoneSearch = normalizePartyDigits(search).replace(/[().\s-]/g, '')

    const searchConditions: Prisma.PartyWhereInput[] = [
      {
        code: {
          contains: search.toUpperCase()
        }
      },
      {
        displayName: {
          contains: search
        }
      },
      {
        normalizedName: {
          contains: normalizeName(search).toLowerCase()
        }
      }
    ]

    if (/^\+?[0-9]{2,15}$/.test(phoneSearch)) {
      searchConditions.push({
        contacts: {
          some: {
            tenantId: actor.tenantId,
            status: 'ACTIVE',
            archivedAt: null,
            privacyLevel: 'TENANT',

            contactType: {
              in: ['PHONE', 'MOBILE', 'WHATSAPP']
            },

            normalizedValue: {
              contains: phoneSearch
            }
          }
        }
      })
    }

    const where: Prisma.PartyWhereInput = {
      tenantId: actor.tenantId,

      ...allowedVisibility(canReadSensitive),

      ...(request.type && request.type !== 'ALL' ? { type: request.type } : {}),

      ...(request.status && request.status !== 'ALL' ? { status: request.status } : {}),

      ...(request.role && request.role !== 'ALL'
        ? {
            roles: {
              some: {
                tenantId: actor.tenantId,
                roleType: request.role,
                status: 'ACTIVE',
                archivedAt: null
              }
            }
          }
        : {}),

      ...(search ? { OR: searchConditions } : {})
    }

    const db = await connectDatabase()

    const [items, total] = await Promise.all([
      db.party.findMany({
        where,
        select: partySelect,

        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],

        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),

      db.party.count({ where })
    ])

    return {
      items: items.map((item) => toRecord(item, canReadSensitive)),
      total,
      page: request.page,
      pageSize: request.pageSize
    }
  }

  async get(context: RpcContext, request: PartyIdRequest): Promise<PartyRecord | null> {
    if (!isPartyIdRequest(request)) {
      invalid()
    }

    const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.VIEW)

    const canReadSensitive = await optionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)

    const db = await connectDatabase()

    const row = await db.party.findFirst({
      where: {
        tenantId: actor.tenantId,
        id: request.partyId,
        ...allowedVisibility(canReadSensitive)
      },
      select: partySelect
    })

    return row ? toRecord(row, canReadSensitive) : null
  }

  async create(context: RpcContext, request: CreatePartyRequest): Promise<PartyRecord> {
    if (!isCreatePartyRequest(request)) {
      invalid()
    }

    const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.MANAGE)

    const values = normalizeFields(request)

    checkType(request.type, values)

    if (needsSensitiveWrite(null, values)) {
      await ensureSensitiveWrite(context)
    }

    const canReadSensitive = await optionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)

    const canActivate = await optionalPermission(context, PARTIES_PERMISSIONS.STATUS_MANAGE)

    const privateRecord = isPrivate({
      privacyLevel: values.privacyLevel ?? 'TENANT',
      isSensitive: values.isSensitive ?? false
    })

    if (privateRecord && !canReadSensitive) {
      denied()
    }

    if (request.opening) {
      if (!canActivate || !canReadSensitive) denied()
      const authority = await authorizePartyOpening(context, request.opening, true)
      if (authority.tenantId !== actor.tenantId || authority.userId !== actor.userId ||
          authority.deviceId !== actor.deviceId || authority.sessionId !== actor.sessionId ||
          authority.membershipId !== actor.membershipId) denied()
    }
    const requestHash = request.opening ? openingHash(['CREATE', request]) : null

    const phone = request.phone == null ? null : normalizePartyRegistrationPhone(request.phone)

    if (request.phone != null && phone === null) {
      invalid()
    }

    const db = await connectDatabase()

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          if (request.opening && requestHash) {
            await requirePartyOpeningScope(tx, actor, request.opening)
            const replay = await replayPartyOpening(tx, actor, request.opening, requestHash)
            if (replay) {
              const saved = await findParty(tx, actor.tenantId, replay[0].partyId)
              return toRecord(saved, canReadSensitive)
            }
          }
          await validateCurrency(tx, values.preferredCurrencyCode)

          const code = await allocatePartyCode(tx, actor.tenantId)

          const now = new Date()

          const created = await tx.party.create({
            data: {
              ...values,

              tenantId: actor.tenantId,
              code,
              type: request.type,

              displayName: normalizeName(request.displayName),

              normalizedName: normalizeName(request.displayName).toLowerCase(),

              status: canActivate ? 'ACTIVE' : 'DRAFT',

              activatedAt: canActivate ? now : null,

              createdById: actor.userId,
              updatedById: actor.userId,
              originDeviceId: actor.deviceId
            },

            select: partySelect
          })

          await appendPartyDataAudit(tx, actor, {
            actionCode: 'PARTY_CREATE',
            resourceType: 'PARTY',
            before: null,
            after: created,

            changedFields: [
              'code',
              'type',
              'displayName',
              ...Object.keys(values),
              'status',
              ...(canActivate ? ['activatedAt'] : [])
            ]
          })

          for (const roleType of request.roleTypes) {
            const role = await tx.partyRole.create({
              data: {
                tenantId: actor.tenantId,
                partyId: created.id,
                roleType,
                status: 'ACTIVE',
                activatedAt: now,
                createdById: actor.userId,
                updatedById: actor.userId
              },

              select: {
                id: true,
                tenantId: true,
                version: true,
                status: true
              }
            })

            await appendPartyDataAudit(tx, actor, {
              actionCode: 'PARTY_ROLE_CREATE',
              resourceType: 'PARTY_ROLE',
              before: null,
              after: role,
              partyId: created.id,

              changedFields: ['roleType', 'status', 'activatedAt']
            })
          }

          if (phone !== null) {
            const contact = await tx.partyContact.create({
              data: {
                tenantId: actor.tenantId,
                partyId: created.id,
                contactType: 'MOBILE',

                value: phone,
                normalizedValue: phone,

                status: 'ACTIVE',
                isPrimary: true,
                isPreferred: true,
                privacyLevel: 'TENANT',

                createdById: actor.userId,
                updatedById: actor.userId
              },

              select: {
                id: true,
                tenantId: true,
                version: true,
                status: true
              }
            })

            await appendPartyDataAudit(tx, actor, {
              actionCode: 'PARTY_CONTACT_CREATE',
              resourceType: 'PARTY_CONTACT',
              before: null,
              after: contact,
              partyId: created.id,

              changedFields: [
                'contactType',
                'value',
                'normalizedValue',
                'status',
                'isPrimary',
                'isPreferred',
                'privacyLevel'
              ]
            })
          }

          if (request.opening && requestHash) {
            await postPartyOpeningBatch(tx, actor, created.id, request.opening, requestHash)
          }
          const saved = await findParty(tx, actor.tenantId, created.id)

          return toRecord(saved, canReadSensitive)
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          timeout: 60000
        }
      )
    } catch (error: unknown) {
      return mapFailure(error)
    }
  }

  async update(context: RpcContext, request: UpdatePartyRequest): Promise<PartyRecord> {
    if (!isUpdatePartyRequest(request)) {
      invalid()
    }

    const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.MANAGE)

    const db = await connectDatabase()

    const before = await db.party.findFirst({
      where: {
        tenantId: actor.tenantId,
        id: request.partyId
      },
      select: partySelect
    })

    if (!before) notFound()

    if (before.version !== request.version) {
      conflict()
    }

    const changes = normalizeFields(request.changes)

    checkType(before.type, changes)

    const sensitiveAuthorized = needsSensitiveWrite(before, changes)

    if (sensitiveAuthorized) {
      await ensureSensitiveWrite(context)
    }

    const canReadSensitive = await optionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)

    checkSensitiveRead(before, canReadSensitive)

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          const current = await findParty(tx, actor.tenantId, request.partyId)

          assertWritable(actor, current, request.version, sensitiveAuthorized, changes)

          checkType(current.type, changes)

          if (
            isPrivate({
              privacyLevel: changes.privacyLevel ?? current.privacyLevel,

              isSensitive: changes.isSensitive ?? current.isSensitive
            }) &&
            !canReadSensitive
          ) {
            denied()
          }

          if (Object.hasOwn(changes, 'preferredCurrencyCode')) {
            await validateCurrency(tx, changes.preferredCurrencyCode)
          }

          const updated = await tx.party.updateMany({
            where: {
              tenantId: actor.tenantId,
              id: current.id,
              version: request.version
            },

            data: {
              ...changes,

              ...(changes.displayName !== undefined
                ? {
                    normalizedName: normalizeName(changes.displayName).toLowerCase()
                  }
                : {}),

              updatedById: actor.userId,

              version: {
                increment: 1
              }
            }
          })

          if (updated.count !== 1) {
            conflict()
          }

          const row = await findParty(tx, actor.tenantId, current.id)

          await appendPartyDataAudit(tx, actor, {
            actionCode: 'PARTY_UPDATE',
            resourceType: 'PARTY',
            before: current,
            after: row,
            changedFields: Object.keys(changes)
          })

          return toRecord(row, canReadSensitive)
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error: unknown) {
      return mapFailure(error)
    }
  }

  async changeStatus(context: RpcContext, request: PartyStatusRequest): Promise<PartyRecord> {
    if (!isPartyStatusRequest(request)) {
      invalid()
    }

    const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.STATUS_MANAGE)

    const db = await connectDatabase()

    const before = await db.party.findFirst({
      where: {
        tenantId: actor.tenantId,
        id: request.partyId
      },
      select: partySelect
    })

    if (!before) notFound()

    if (before.version !== request.version) {
      conflict()
    }

    const sensitiveAuthorized = isPrivate(before)

    if (sensitiveAuthorized) {
      await ensureSensitiveWrite(context)
    }

    const canReadSensitive = await optionalPermission(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)

    checkSensitiveRead(before, canReadSensitive)

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          const current = await findParty(tx, actor.tenantId, request.partyId)

          if (current.version !== request.version) {
            conflict()
          }

          if (current.isSystemProtected || !transitions[current.status].includes(request.status)) {
            invalid()
          }

          if (isPrivate(current) && (!sensitiveAuthorized || !canReadSensitive)) {
            denied()
          }

          const now = new Date()

          const changed = await tx.party.updateMany({
            where: {
              tenantId: actor.tenantId,
              id: current.id,
              version: request.version
            },

            data: {
              status: request.status,

              ...(request.status === 'ACTIVE' ? { activatedAt: now } : {}),

              ...(request.status === 'ON_HOLD' ? { suspendedAt: now } : {}),

              ...(request.status === 'BLOCKED' ? { blockedAt: now } : {}),

              updatedById: actor.userId,

              version: {
                increment: 1
              }
            }
          })

          if (changed.count !== 1) {
            conflict()
          }

          const row = await findParty(tx, actor.tenantId, current.id)

          await appendPartyDataAudit(tx, actor, {
            actionCode: 'PARTY_STATUS_CHANGE',
            resourceType: 'PARTY',
            before: current,
            after: row,

            changedFields: [
              'status',

              ...(request.status === 'ACTIVE' ? ['activatedAt'] : []),

              ...(request.status === 'ON_HOLD' ? ['suspendedAt'] : []),

              ...(request.status === 'BLOCKED' ? ['blockedAt'] : [])
            ]
          })

          return toRecord(row, canReadSensitive)
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error: unknown) {
      return mapFailure(error)
    }
  }
}

export const partiesService = new PartiesService()
