// src/main/modules/tax/tax.rates.service.ts
// Tenant-scoped, version-guarded TaxRate administration. No tax rate is hardcoded.

import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import {
  isTaxRateListRequest, isCreateTaxRateRequest,
  isUpdateTaxRateRequest, isChangeTaxRateStatusRequest,
  isTaxRateRuleOptionsRequest
} from '../../../shared/contracts/tax'
import type {
  TaxRateListRequest, TaxRateListResult, TaxRateDetailRecord,
  TaxRateValues, CreateTaxRateRequest, UpdateTaxRateRequest,
  ChangeTaxRateStatusRequest, TaxRateRuleOptionsRequest,
  TaxRateRuleOptionsResult, TaxRateStatus
} from '../../../shared/contracts/tax'
import { authorizeTaxOperation, TAX_PERMISSIONS } from './tax.permissions'

type Tx = Prisma.TransactionClient
const detailInclude = {
  taxRule: { select: { code: true, name: true, status: true,
    effectiveFrom: true, effectiveUntil: true } }
} as const satisfies Prisma.TaxRateInclude

type RateRow = Prisma.TaxRateGetPayload<{ include: typeof detailInclude }>

function invalid(): never { throw new RpcFault('INVALID_PAYLOAD') }
function conflict(): never { throw new RpcFault('INVALID_REQUEST') }
function iso(value: Date | null): string | null { return value?.toISOString() ?? null }
function date(value: string | null): Date | null { return value === null ? null : new Date(value) }
function optional(value: string | null): string | null { return value?.trim() || null }
function bigint(value: string | null): bigint | null { return value === null ? null : BigInt(value) }

function toRecord(row: RateRow): TaxRateDetailRecord {
  return {
    id: row.id, tenantId: row.tenantId, taxRuleId: row.taxRuleId,
    rateKey: row.rateKey, name: row.name, description: row.description,
    taxRuleCode: row.taxRule.code, taxRuleName: row.taxRule.name,
    taxRuleStatus: row.taxRule.status, status: row.status,
    calculation: row.calculation, taxableBase: row.taxableBase,
    rateNumerator: row.rateNumerator?.toString() ?? null,
    rateDenominator: row.rateDenominator?.toString() ?? null,
    fixedAmountMinor: row.fixedAmountMinor?.toString() ?? null,
    fixedCurrencyCode: row.fixedCurrencyCode,
    fixedQuantityScale: row.fixedQuantityScale,
    roundingMode: row.roundingMode, roundPerLine: row.roundPerLine,
    minimumTaxableBaseMinor: row.minimumTaxableBaseMinor?.toString() ?? null,
    maximumTaxableBaseMinor: row.maximumTaxableBaseMinor?.toString() ?? null,
    effectiveFrom: row.effectiveFrom.toISOString(), effectiveUntil: iso(row.effectiveUntil),
    legalReference: row.legalReference, sourceReference: row.sourceReference,
    sourceDocumentVersion: row.sourceDocumentVersion,
    approvedAt: iso(row.approvedAt), activatedAt: iso(row.activatedAt),
    suspendedAt: iso(row.suspendedAt), expiredAt: iso(row.expiredAt),
    supersededAt: iso(row.supersededAt), revokedAt: iso(row.revokedAt),
    version: row.version, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString()
  }
}

function fields(input: TaxRateValues) {
  return {
    taxRuleId: input.taxRuleId,
    rateKey: input.rateKey, name: optional(input.name),
    description: optional(input.description), calculation: input.calculation,
    taxableBase: input.taxableBase, rateNumerator: bigint(input.rateNumerator),
    rateDenominator: bigint(input.rateDenominator),
    fixedAmountMinor: bigint(input.fixedAmountMinor),
    fixedCurrencyCode: input.fixedCurrencyCode,
    fixedQuantityScale: input.fixedQuantityScale,
    roundingMode: input.roundingMode, roundPerLine: input.roundPerLine,
    minimumTaxableBaseMinor: bigint(input.minimumTaxableBaseMinor),
    maximumTaxableBaseMinor: bigint(input.maximumTaxableBaseMinor),
    effectiveFrom: new Date(input.effectiveFrom), effectiveUntil: date(input.effectiveUntil),
    legalReference: optional(input.legalReference),
    sourceReference: optional(input.sourceReference),
    sourceDocumentVersion: optional(input.sourceDocumentVersion)
  }
}

function handleError(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError &&
      ['P2002', 'P2003', 'P2025', 'P2034'].includes(error.code)) conflict()
  throw error
}

async function validateReferences(tx: Tx, tenantId: string, data: TaxRateValues): Promise<void> {
  const rule = await tx.taxRule.findFirst({
    where: { id: data.taxRuleId, tenantId, status: { not: 'ARCHIVED' } },
    select: { id: true, taxCategoryId: true }
  })
  if (!rule) conflict()
  const category = await tx.taxCategory.findFirst({
    where: { id: rule.taxCategoryId, tenantId, status: 'ACTIVE' }, select: { id: true }
  })
  if (!category) conflict()
  if (data.calculation === 'PERCENTAGE') {
    if (data.rateNumerator === null || data.rateDenominator === null ||
      BigInt(data.rateDenominator) <= 0n) invalid()
  } else {
    if (data.fixedCurrencyCode === null) invalid()
    const currency = await tx.currency.findFirst({
      where: { code: data.fixedCurrencyCode, status: 'ACTIVE' }, select: { code: true }
    })
    if (!currency) conflict()
  }
}

async function requireRow(tx: Tx, tenantId: string, rateId: string): Promise<RateRow> {
  const row = await tx.taxRate.findFirst({ where: { tenantId, id: rateId }, include: detailInclude })
  if (!row) conflict()
  return row
}

async function validateActivation(tx: Tx, tenantId: string, row: RateRow): Promise<void> {
  // Rates cannot be used until their rule is ACTIVE. The rules UI arrives in H.
  if (row.taxRule.status !== 'ACTIVE' || row.effectiveFrom < row.taxRule.effectiveFrom ||
      row.taxRule.effectiveUntil !== null &&
      (row.effectiveUntil === null || row.effectiveUntil > row.taxRule.effectiveUntil)) conflict()
  const conflicts = await tx.taxRate.findFirst({
    where: {
      tenantId, taxRuleId: row.taxRuleId, rateKey: row.rateKey,
      status: 'ACTIVE', id: { not: row.id },
      effectiveFrom: { lt: row.effectiveUntil ?? new Date('9999-12-31T23:59:59.999Z') },
      OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: row.effectiveFrom } }]
    }, select: { id: true }
  })
  if (conflicts) conflict()
}

export class TaxRatesService {
  async list(context: RpcContext, request: TaxRateListRequest): Promise<TaxRateListResult> {
    if (!isTaxRateListRequest(request)) invalid()
    const actor = await authorizeTaxOperation(context, TAX_PERMISSIONS.RATES_VIEW)
    const db = await connectDatabase()
    const search = request.search?.trim()
    const where: Prisma.TaxRateWhereInput = {
      tenantId: actor.tenantId,
      ...(request.taxRuleId ? { taxRuleId: request.taxRuleId } : {}),
      ...(request.status && request.status !== 'ALL' ? { status: request.status } : {}),
      ...(search ? { OR: [
        { rateKey: { contains: search } },
        { name: { contains: search } },
        { taxRule: { name: { contains: search } } },
        { taxRule: { code: { contains: search } } }
      ] } : {})
    }
    const [total, rows] = await db.$transaction([
      db.taxRate.count({ where }),
      db.taxRate.findMany({ where, include: detailInclude,
        orderBy: [{ effectiveFrom: 'desc' }, { rateKey: 'asc' }, { id: 'asc' }],
        skip: (request.page - 1) * request.pageSize, take: request.pageSize })
    ])
    return { page: request.page, pageSize: request.pageSize, total, items: rows.map(toRecord) }
  }

  async ruleOptions(context: RpcContext, request: TaxRateRuleOptionsRequest): Promise<TaxRateRuleOptionsResult> {
    if (!isTaxRateRuleOptionsRequest(request)) invalid()
    const actor = await authorizeTaxOperation(context, TAX_PERMISSIONS.RATES_VIEW)
    const db = await connectDatabase()
    const search = request.search?.trim()
    const where: Prisma.TaxRuleWhereInput = {
      tenantId: actor.tenantId, status: { in: ['DRAFT','ACTIVE','SUSPENDED'] },
      ...(search ? { OR: [{ code: { contains: search } }, { name: { contains: search } }] } : {})
    }
    const [total, rows] = await db.$transaction([
      db.taxRule.count({ where }),
      db.taxRule.findMany({ where, select: {
        id: true, code: true, name: true, status: true, taxCategoryId: true,
        effectiveFrom: true, effectiveUntil: true,
        taxCategory: { select: { name: true } }
      }, orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (request.page - 1) * request.pageSize, take: request.pageSize })
    ])
    return { page: request.page, pageSize: request.pageSize, total,
      items: rows.map(row => ({ id: row.id, code: row.code, name: row.name,
        status: row.status, taxCategoryId: row.taxCategoryId,
        taxCategoryName: row.taxCategory.name,
        effectiveFrom: row.effectiveFrom.toISOString(), effectiveUntil: iso(row.effectiveUntil)
      })) }
  }

  async create(context: RpcContext, request: CreateTaxRateRequest): Promise<TaxRateDetailRecord> {
    if (!isCreateTaxRateRequest(request)) invalid()
    const actor = await authorizeTaxOperation(context, TAX_PERMISSIONS.RATES_MANAGE)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx: Tx) => {
        await validateReferences(tx, actor.tenantId, request)
        const created = await tx.taxRate.create({ data: {
          ...fields(request), tenantId: actor.tenantId, status: 'DRAFT',
          createdById: actor.userId, updatedById: actor.userId, originDeviceId: actor.deviceId
        }, include: detailInclude })
        return toRecord(created)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { handleError(error) }
  }

  async update(context: RpcContext, request: UpdateTaxRateRequest): Promise<TaxRateDetailRecord> {
    if (!isUpdateTaxRateRequest(request)) invalid()
    const actor = await authorizeTaxOperation(context, TAX_PERMISSIONS.RATES_MANAGE)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx: Tx) => {
        const before = await requireRow(tx, actor.tenantId, request.rateId)
        if (before.version !== request.version || before.status !== 'DRAFT') conflict()
        await validateReferences(tx, actor.tenantId, request)
        const result = await tx.taxRate.updateMany({
          where: { id: request.rateId, tenantId: actor.tenantId, status: 'DRAFT', version: request.version },
          data: { ...fields(request), updatedById: actor.userId, version: { increment: 1 } }
        })
        if (result.count !== 1) conflict()
        return toRecord(await requireRow(tx, actor.tenantId, request.rateId))
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { handleError(error) }
  }

  async changeStatus(context: RpcContext, request: ChangeTaxRateStatusRequest): Promise<TaxRateDetailRecord> {
    if (!isChangeTaxRateStatusRequest(request)) invalid()
    const actor = await authorizeTaxOperation(context, TAX_PERMISSIONS.RATES_MANAGE)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx: Tx) => {
        const before = await requireRow(tx, actor.tenantId, request.rateId)
        if (before.version !== request.version) conflict()
        const allowed: Record<TaxRateStatus, readonly TaxRateStatus[]> = {
          DRAFT: ['APPROVED'], APPROVED: ['ACTIVE', 'REVOKED'],
          ACTIVE: ['SUSPENDED','EXPIRED','SUPERSEDED','REVOKED'],
          SUSPENDED: ['ACTIVE','EXPIRED','REVOKED'],
          EXPIRED: [], SUPERSEDED: [], REVOKED: []
        }
        if (!allowed[before.status].includes(request.status)) conflict()
        if (request.status === 'ACTIVE') await validateActivation(tx, actor.tenantId, before)
        const now = new Date()
        const result = await tx.taxRate.updateMany({
          where: { id: request.rateId, tenantId: actor.tenantId, version: request.version,
            status: before.status },
          data: {
            status: request.status, version: { increment: 1 }, updatedById: actor.userId,
            ...(request.status === 'APPROVED' ? {
              approvedById: actor.userId, approvedAt: now,
              approvalReference: optional(request.approvalReference ?? null)
            } : {}),
            ...(request.status === 'ACTIVE' ? { activatedAt: now } : {}),
            ...(request.status === 'SUSPENDED' ? { suspendedAt: now } : {}),
            ...(request.status === 'EXPIRED' ? { expiredAt: now } : {}),
            ...(request.status === 'SUPERSEDED' ? { supersededAt: now } : {}),
            ...(request.status === 'REVOKED' ? { revokedAt: now } : {})
          }
        })
        if (result.count !== 1) conflict()
        return toRecord(await requireRow(tx, actor.tenantId, request.rateId))
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { handleError(error) }
  }
}
export const taxRatesService = new TaxRatesService()
