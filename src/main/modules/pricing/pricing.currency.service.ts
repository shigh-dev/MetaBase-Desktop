// src/main/modules/pricing/pricing.currency.service.ts

import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'

import {
  isCurrencyRatesRequest,
  isSetCurrencyRateRequest,
  isCreateCurrencyRequest,
  isCurrencyGetRequest,
  isCurrencyListRequest
} from '../../../shared/contracts/pricing'

import type {
  CurrencyRatesRequest,
  SetCurrencyRateRequest,
  CreateCurrencyRequest,
  CurrencyGetRequest,
  CurrencyListRequest,
  CurrencyListResult,
  CurrencyRecord
} from '../../../shared/contracts/pricing'

import {
  currencySearchCodes,
  isCurrencyReference
} from '../../../shared/contracts/currency-reference'

import {
  normalizeMoneyDigits
} from '../../../shared/contracts/money-input'

import {
  authorizePricingOperation,
  PRICING_PERMISSIONS
} from './pricing.permissions'

import { readOpeningCurrencies, saveOpeningRate } from './pricing.exchange-rate.service'
import type { PricingActor } from './pricing.permissions'

const currencySelect = {
  id: true,
  code: true,
  numericCode: true,
  name: true,
  nativeName: true,
  symbol: true,
  narrowSymbol: true,
  minorUnits: true,
  status: true,
  isIso4217: true,
  isCustom: true,
  description: true,
  version: true
} as const satisfies Prisma.CurrencySelect

type CurrencyRow = Prisma.CurrencyGetPayload<{
  select: typeof currencySelect
}>

function toRecord(row: CurrencyRow): CurrencyRecord {
  const record: CurrencyRecord = {
    id: row.id,
    code: row.code,
    numericCode: row.numericCode,
    name: row.name,
    nativeName: row.nativeName,
    symbol: row.symbol,
    narrowSymbol: row.narrowSymbol,
    minorUnits: row.minorUnits,
    status: row.status,
    isIso4217: row.isIso4217,
    isCustom: row.isCustom,
    description: row.description,
    version: row.version
  }

  if (!isCurrencyReference(record)) {
    throw new RpcFault('INTERNAL_ERROR')
  }

  return record
}

async function requireInstallationOwner(tx: Prisma.TransactionClient, actor: PricingActor): Promise<void> {
  const now = new Date()
  const tenants = await tx.tenant.findMany({
    select: { id: true, status: true, archivedAt: true }, take: 2
  })
  if (tenants.length !== 1 || tenants[0]?.id !== actor.tenantId ||
    tenants[0].status !== 'ACTIVE' || tenants[0].archivedAt !== null) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const member = await tx.userMembership.findFirst({
    where: { id: actor.membershipId, tenantId: actor.tenantId, userId: actor.userId,
      status: 'ACTIVE', archivedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    select: { id: true }
  })
  if (!member) throw new RpcFault('ACCESS_DENIED')
  const session = await tx.userSession.findFirst({
    where: { id: actor.sessionId, tenantId: actor.tenantId, userId: actor.userId, deviceId: actor.deviceId,
      status: 'ACTIVE', revokedAt: null, absoluteExpiresAt: { gt: now } },
    select: { id: true }
  })
  if (!session) throw new RpcFault('ACCESS_DENIED')
  const role = await tx.role.findFirst({
    where: { tenantId: actor.tenantId, ownerKey: actor.tenantId, code: 'OWNER', kind: 'TENANT',
      status: 'ACTIVE', archivedAt: null, isSystemProtected: true, isAssignable: false },
    select: { id: true }
  })
  if (!role) throw new RpcFault('ACCESS_DENIED')
  const assignment = await tx.roleAssignment.findFirst({
    where: { tenantId: actor.tenantId, membershipId: actor.membershipId, roleId: role.id,
      scope: 'TENANT', targetKey: `TENANT:${actor.tenantId}`, status: 'ACTIVE', revokedAt: null,
      validFrom: { lte: now }, OR: [{ validUntil: null }, { validUntil: { gt: now } }] },
    select: { id: true }
  })
  if (!assignment) throw new RpcFault('ACCESS_DENIED')
}

function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex')
}

async function appendCurrencyAudit(
  tx: Prisma.TransactionClient, actor: PricingActor, row: { id: string; code: string; version: number },
  afterSnapshot: Prisma.InputJsonObject, actionCode: 'CURRENCY_CREATE' | 'EXCHANGE_RATE_APPROVE',
  legalEntityId?: string
): Promise<void> {
  const originNodeKey = `desktop:${actor.deviceId}`
  const chainKey = `pricing.currencies.v1:${originNodeKey}`
  const previous = await tx.auditEvent.findFirst({
    where: { tenantId: actor.tenantId, chainKey }, orderBy: { chainSequence: 'desc' },
    select: { chainSequence: true, eventHash: true }
  })
  const chainSequence = (previous?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) throw new RpcFault('CONFLICT')
  const eventId = randomUUID()
  const occurredAt = new Date()
  const previousEventHash = previous?.eventHash ?? null
  const envelope = { eventId, tenantId: actor.tenantId, actorUserId: actor.userId,
    actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId, originNodeKey, chainKey,
    chainSequence: chainSequence.toString(), previousEventHash, actionCode,
    resourceId: row.id, occurredAt: occurredAt.toISOString(), afterSnapshot }
  await tx.auditEvent.create({ data: {
    eventId, tenantId: actor.tenantId, actorUserId: actor.userId, actorMembershipId: actor.membershipId,
    actorDeviceId: actor.deviceId, actorKind: 'USER', category: 'CONFIGURATION', outcome: 'SUCCESS',
    origin: 'DESKTOP', actionCode, resourceType: actionCode === 'CURRENCY_CREATE' ? 'CURRENCY' : 'EXCHANGE_RATE',
    ...(legalEntityId ? { legalEntityId } : {}), resourceId: row.id,
    resourceCodeSnapshot: row.code, resourceVersionAfter: row.version, afterSnapshot,
    afterStateHash: digest(afterSnapshot), hasFieldChanges: true, isSecurityRelevant: true,
    sensitivity: 'INTERNAL', retentionClass: 'BUSINESS', redactionPolicyKey: 'pricing.currencies.v1',
    payloadRedacted: true, originNodeKey, originDeviceId: actor.deviceId, chainKey, chainSequence,
    previousEventHash, eventHash: digest(envelope), hashAlgorithm: 'SHA-256', canonicalizationVersion: 1, occurredAt
  }, select: { id: true } })
}

async function requireActiveEntity(tx: Prisma.TransactionClient, actor: PricingActor, legalEntityId: string) {
  const entity = await tx.legalEntity.findFirst({
    where: { tenantId: actor.tenantId, id: legalEntityId, status: 'ACTIVE', archivedAt: null },
    select: { id: true }
  })
  if (!entity) throw new RpcFault('ACCESS_DENIED')
}

export class PricingCurrencyService {
  async rates(context: RpcContext, request: CurrencyRatesRequest) {
    if (!isCurrencyRatesRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePricingOperation(context, PRICING_PERMISSIONS.CURRENCIES_VIEW)
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await requireActiveEntity(tx, actor, request.legalEntityId)
      return readOpeningCurrencies(tx, { tenantId: actor.tenantId, legalEntityId: request.legalEntityId })
    })
  }

  async setRate(context: RpcContext, request: SetCurrencyRateRequest) {
    if (!isSetCurrencyRateRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePricingOperation(context, PRICING_PERMISSIONS.CURRENCIES_CREATE)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async tx => {
        await requireInstallationOwner(tx, actor)
        await requireActiveEntity(tx, actor, request.legalEntityId)
        const result = await saveOpeningRate(tx, actor, request)
        if (result.changed) {
          await appendCurrencyAudit(tx, actor, { id: result.id, code: request.currencyCode, version: 1 }, {
            legalEntityId: request.legalEntityId, currencyCode: request.currencyCode,
            functionalCurrencyCode: request.functionalCurrencyCode, previousRateId: request.previousRateId,
            rate: request.rate, status: 'APPROVED'
          }, 'EXCHANGE_RATE_APPROVE', request.legalEntityId)
        }
        return { ...result, ...request }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') throw new RpcFault('CONFLICT')
        if (error.code === 'P2034') throw new RpcFault('BUSY')
      }
      throw error
    }
  }

  async create(context: RpcContext, request: CreateCurrencyRequest): Promise<CurrencyRecord> {
    if (!isCreateCurrencyRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePricingOperation(context, PRICING_PERMISSIONS.CURRENCIES_CREATE)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx) => {
        await requireInstallationOwner(tx, actor)
        const existing = await tx.currency.findUnique({ where: { code: request.code }, select: { id: true } })
        if (existing) throw new RpcFault('CONFLICT')
        const normalize = (value: string | null): string | null => value === null ? null : value.normalize('NFKC').trim()
        const record = toRecord(await tx.currency.create({
          data: { code: request.code, name: request.name.normalize('NFKC').trim(),
            nativeName: normalize(request.nativeName), symbol: normalize(request.symbol), minorUnits: request.minorUnits,
            status: 'ACTIVE', isIso4217: false, isCustom: true }, select: currencySelect
        }))
        await appendCurrencyAudit(tx, actor, record, {
          code: record.code, minorUnits: record.minorUnits, status: record.status,
          isCustom: record.isCustom, isIso4217: record.isIso4217, version: record.version
        }, 'CURRENCY_CREATE')
        return record
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') throw new RpcFault('CONFLICT')
        if (error.code === 'P2034') throw new RpcFault('BUSY')
      }
      throw error
    }
  }

  async list(
    context: RpcContext,
    request: CurrencyListRequest
  ): Promise<CurrencyListResult> {
    if (!isCurrencyListRequest(request)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    await authorizePricingOperation(
      context,
      PRICING_PERMISSIONS.CURRENCIES_VIEW
    )

    const search = request.search?.trim() ?? ''
    const localCodes = currencySearchCodes(search)

    const where: Prisma.CurrencyWhereInput = {
      ...(request.status && request.status !== 'ALL'
        ? { status: request.status }
        : {}),

      ...(search
        ? {
            OR: [
              { code: { contains: search.toUpperCase() } },
              { name: { contains: search } },
              { nativeName: { contains: search } },
              { symbol: { contains: search } },
              { narrowSymbol: { contains: search } },
              {
                numericCode: {
                  contains: normalizeMoneyDigits(search)
                }
              },
              ...(localCodes.length > 0
                ? [{ code: { in: localCodes } }]
                : [])
            ]
          }
        : {})
    }

    const db = await connectDatabase()

    const [items, total] = await db.$transaction([
      db.currency.findMany({
        where,
        select: currencySelect,
        orderBy: [{ code: 'asc' }],
        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),

      db.currency.count({ where })
    ])

    return {
      items: items.map(toRecord),
      total,
      page: request.page,
      pageSize: request.pageSize
    }
  }

  async get(
    context: RpcContext,
    request: CurrencyGetRequest
  ): Promise<CurrencyRecord | null> {
    if (!isCurrencyGetRequest(request)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    await authorizePricingOperation(
      context,
      PRICING_PERMISSIONS.CURRENCIES_VIEW
    )

    const db = await connectDatabase()

    const found = await db.currency.findUnique({
      where: { code: request.currencyCode },
      select: currencySelect
    })

    return found ? toRecord(found) : null
  }
}

export const pricingCurrencyService =
  new PricingCurrencyService()
