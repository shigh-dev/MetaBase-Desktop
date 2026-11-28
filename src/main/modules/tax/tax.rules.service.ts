// src/main/modules/tax/tax.rules.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'

import {
  isTaxRuleListRequest, isCreateTaxRuleRequest,
  isUpdateTaxRuleRequest, isChangeTaxRuleStatusRequest
} from '../../../shared/contracts/tax'

import type {
  TaxRuleValues, TaxRuleListRequest, TaxRuleListResult,
  TaxRuleDetailRecord, CreateTaxRuleRequest, UpdateTaxRuleRequest,
  ChangeTaxRuleStatusRequest, TaxRuleStatus
} from '../../../shared/contracts/tax'

import { TAX_PERMISSIONS, authorizeTaxOperation } from './tax.permissions'
import {
  isRegisterTaxRuleRequest, nextTaxPolicyCode
} from '../../../shared/contracts/tax-policy-entry'
import type { RegisterTaxRuleRequest } from '../../../shared/contracts/tax-policy-entry'

type Tx = Prisma.TransactionClient

const detailInclude = {
  taxCategory: { select: { name: true } },
  product: { select: { name: true } },
  _count: { select: { rates: true, exemptions: true } }
} as const satisfies Prisma.TaxRuleInclude

type Row = Prisma.TaxRuleGetPayload<{ include: typeof detailInclude }>

function fault(): never {
  throw new RpcFault('INVALID_REQUEST')
}

function iso(d: Date | null): string | null {
  return d?.toISOString() ?? null
}

function nullable(s: string | null): string | null {
  return s?.trim() || null
}

function toRecord(r: Row): TaxRuleDetailRecord {
  return {
    id: r.id, tenantId: r.tenantId, legalEntityId: r.legalEntityId,
    taxCategoryId: r.taxCategoryId, productId: r.productId,
    code: r.code, name: r.name, description: r.description, status: r.status,
    transactionType: r.transactionType, mechanism: r.mechanism,
    treatment: r.treatment, inclusionMode: r.inclusionMode,
    countryCode: r.countryCode, regionCode: r.regionCode, cityCode: r.cityCode,
    jurisdictionCode: r.jurisdictionCode, taxAuthorityCode: r.taxAuthorityCode,
    taxAuthorityName: r.taxAuthorityName, legalReference: r.legalReference,
    legalReferenceUrl: r.legalReferenceUrl, regulationVersion: r.regulationVersion,
    isCompound: r.isCompound, compoundSequence: r.compoundSequence,
    isDefaultForCategory: r.isDefaultForCategory,
    requiresTaxIdentification: r.requiresTaxIdentification,
    requiresExemptionCertificate: r.requiresExemptionCertificate,
    appliesToDomestic: r.appliesToDomestic,
    appliesToImport: r.appliesToImport,
    appliesToExport: r.appliesToExport,
    priority: r.priority,
    effectiveFrom: r.effectiveFrom.toISOString(),
    effectiveUntil: iso(r.effectiveUntil),
    internalNotes: r.internalNotes, version: r.version,
    taxCategoryName: r.taxCategory.name,
    productName: r.product?.name ?? null,
    rateCount: r._count.rates,
    exemptionCount: r._count.exemptions,
    approvedAt: iso(r.approvedAt), activatedAt: iso(r.activatedAt),
    suspendedAt: iso(r.suspendedAt), expiredAt: iso(r.expiredAt),
    supersededAt: iso(r.supersededAt), archivedAt: iso(r.archivedAt),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString()
  }
}

function fields(v: TaxRuleValues) {
  return {
    legalEntityId: v.legalEntityId, taxCategoryId: v.taxCategoryId,
    productId: v.productId, code: v.code, name: v.name.trim(),
    description: nullable(v.description), transactionType: v.transactionType,
    mechanism: v.mechanism, treatment: v.treatment,
    inclusionMode: v.inclusionMode, countryCode: v.countryCode,
    regionCode: v.regionCode, cityCode: v.cityCode,
    jurisdictionCode: v.jurisdictionCode,
    taxAuthorityCode: nullable(v.taxAuthorityCode),
    taxAuthorityName: nullable(v.taxAuthorityName),
    legalReference: nullable(v.legalReference),
    legalReferenceUrl: nullable(v.legalReferenceUrl),
    regulationVersion: nullable(v.regulationVersion),
    isCompound: v.isCompound, compoundSequence: v.compoundSequence,
    isDefaultForCategory: v.isDefaultForCategory,
    requiresTaxIdentification: v.requiresTaxIdentification,
    requiresExemptionCertificate: v.requiresExemptionCertificate,
    appliesToDomestic: v.appliesToDomestic,
    appliesToImport: v.appliesToImport,
    appliesToExport: v.appliesToExport,
    priority: v.priority,
    effectiveFrom: new Date(v.effectiveFrom),
    effectiveUntil: v.effectiveUntil ? new Date(v.effectiveUntil) : null,
    internalNotes: nullable(v.internalNotes)
  }
}

async function requireRow(
  tx: Tx, tenantId: string, ruleId: string
): Promise<Row> {
  const row = await tx.taxRule.findFirst({
    where: { id: ruleId, tenantId },
    include: detailInclude
  })

  if (!row) fault()

  return row
}

async function validateReferences(
  tx: Tx, tenantId: string, v: TaxRuleValues
): Promise<void> {
  const category = await tx.taxCategory.findFirst({
    where: { tenantId, id: v.taxCategoryId, status: 'ACTIVE' },
    select: { id: true }
  })

  if (!category) fault()

  if (v.legalEntityId) {
    const entity = await tx.legalEntity.findFirst({
      where: {
        id: v.legalEntityId, tenantId,
        status: 'ACTIVE', archivedAt: null
      },
      select: { id: true }
    })

    if (!entity) fault()
  }

  if (v.productId) {
    const product = await tx.product.findFirst({
      where: { tenantId, id: v.productId, status: 'ACTIVE' },
      select: { taxCategoryId: true }
    })

    if (!product || product.taxCategoryId !== v.taxCategoryId) fault()
  }
}

async function validateActivation(
  tx: Tx, tenantId: string, row: Row
): Promise<void> {
  const now = new Date()

  if (
    row.effectiveFrom > now ||
    (row.effectiveUntil !== null && row.effectiveUntil <= now)
  ) fault()

  await validateReferences(tx, tenantId, {
    ...row,
    effectiveFrom: row.effectiveFrom.toISOString(),
    effectiveUntil: iso(row.effectiveUntil)
  })

  if (!row.isCompound) {
    const collision = await tx.taxRule.findFirst({
      where: {
        tenantId, id: { not: row.id }, status: 'ACTIVE',
        isCompound: false,
        taxCategoryId: row.taxCategoryId,
        productId: row.productId,
        legalEntityId: row.legalEntityId,
        countryCode: row.countryCode,
        regionCode: row.regionCode,
        cityCode: row.cityCode,
        jurisdictionCode: row.jurisdictionCode,
        mechanism: row.mechanism,
        priority: row.priority,
        effectiveFrom: {
          lt: row.effectiveUntil ?? new Date('9999-12-31T23:59:59.999Z')
        },
        OR: [
          { effectiveUntil: null },
          { effectiveUntil: { gt: row.effectiveFrom } }
        ]
      },
      select: { id: true }
    })

    if (collision) fault()
  }

  if (row.isDefaultForCategory) {
    const collision = await tx.taxRule.findFirst({
      where: {
        tenantId,
        id: { not: row.id },
        status: 'ACTIVE',
        isDefaultForCategory: true,
        taxCategoryId: row.taxCategoryId,
        legalEntityId: row.legalEntityId,
        countryCode: row.countryCode,
        regionCode: row.regionCode,
        jurisdictionCode: row.jurisdictionCode,
        effectiveFrom: {
          lt: row.effectiveUntil ?? new Date('9999-12-31T23:59:59.999Z')
        },
        OR: [
          { effectiveUntil: null },
          { effectiveUntil: { gt: row.effectiveFrom } }
        ]
      },
      select: { id: true }
    })

    if (collision) fault()
  }
}

function handle(error: unknown): never {
  if (error instanceof RpcFault) throw error

  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    ['P2002', 'P2003', 'P2025', 'P2034'].includes(error.code)
  ) fault()

  throw error
}

export class TaxRulesService {
  async list(
    context: RpcContext,
    request: TaxRuleListRequest
  ): Promise<TaxRuleListResult> {
    if (!isTaxRuleListRequest(request)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const actor = await authorizeTaxOperation(context, TAX_PERMISSIONS.RULES_VIEW)
    const db = await connectDatabase()
    const term = request.search?.trim()

    const where: Prisma.TaxRuleWhereInput = {
      tenantId: actor.tenantId,
      ...(request.taxCategoryId ? { taxCategoryId: request.taxCategoryId } : {}),
      ...(request.status && request.status !== 'ALL' ? { status: request.status } : {}),
      ...(term ? {
        OR: [
          { code: { contains: term } },
          { name: { contains: term } },
          { taxAuthorityName: { contains: term } }
        ]
      } : {})
    }

    const [total, rows] = await db.$transaction([
      db.taxRule.count({ where }),
      db.taxRule.findMany({
        where, include: detailInclude,
        orderBy: [{ priority: 'desc' }, { name: 'asc' }, { id: 'asc' }],
        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize
      })
    ])

    return {
      page: request.page, pageSize: request.pageSize,
      total, items: rows.map(toRecord)
    }
  }

  async create(
    context: RpcContext,
    request: CreateTaxRuleRequest
  ): Promise<TaxRuleDetailRecord> {
    if (!isCreateTaxRuleRequest(request)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    return this.createRecord(context, request)
  }

  async register(
    context: RpcContext,
    request: RegisterTaxRuleRequest
  ): Promise<TaxRuleDetailRecord> {
    if (!isRegisterTaxRuleRequest(request)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    return this.createRecord(context, request)
  }

  private async createRecord(
    context: RpcContext,
    request: CreateTaxRuleRequest | RegisterTaxRuleRequest
  ): Promise<TaxRuleDetailRecord> {
    const actor = await authorizeTaxOperation(context, TAX_PERMISSIONS.RULES_MANAGE)
    const db = await connectDatabase()

    try {
      return await db.$transaction(async (tx: Tx) => {
        let values: CreateTaxRuleRequest

        if ('code' in request) {
          values = request
        } else {
          const codes = await tx.taxRule.findMany({
            where: {
              tenantId: actor.tenantId,
              code: { startsWith: 'TXR-' }
            },
            select: { code: true }
          })

          const code = nextTaxPolicyCode('TXR', codes.map(row => row.code))

          if (code === null) throw new RpcFault('CONFLICT')

          values = { ...request, code }
        }

        if (!isCreateTaxRuleRequest(values)) {
          throw new RpcFault('INVALID_PAYLOAD')
        }

        await validateReferences(tx, actor.tenantId, values)

        return toRecord(await tx.taxRule.create({
          data: {
            tenantId: actor.tenantId,
            ...fields(values),
            status: 'DRAFT',
            createdById: actor.userId,
            updatedById: actor.userId,
            originDeviceId: actor.deviceId
          },
          include: detailInclude
        }))
      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      })
    } catch (error: unknown) {
      handle(error)
    }
  }

  async update(
    context: RpcContext,
    request: UpdateTaxRuleRequest
  ): Promise<TaxRuleDetailRecord> {
    if (!isUpdateTaxRuleRequest(request)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const actor = await authorizeTaxOperation(context, TAX_PERMISSIONS.RULES_MANAGE)
    const db = await connectDatabase()

    try {
      return await db.$transaction(async (tx: Tx) => {
        const previous = await requireRow(tx, actor.tenantId, request.ruleId)

        if (
          previous.status !== 'DRAFT' ||
          previous.version !== request.version ||
          previous._count.rates > 0
        ) fault()

        await validateReferences(tx, actor.tenantId, request)

        const result = await tx.taxRule.updateMany({
          where: {
            tenantId: actor.tenantId,
            id: previous.id,
            version: request.version,
            status: 'DRAFT'
          },
          data: {
            ...fields(request),
            updatedById: actor.userId,
            version: { increment: 1 }
          }
        })

        if (result.count !== 1) fault()

        return toRecord(await requireRow(tx, actor.tenantId, request.ruleId))
      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      })
    } catch (error: unknown) {
      handle(error)
    }
  }

  async changeStatus(
    context: RpcContext,
    request: ChangeTaxRuleStatusRequest
  ): Promise<TaxRuleDetailRecord> {
    if (!isChangeTaxRuleStatusRequest(request)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const actor = await authorizeTaxOperation(context, TAX_PERMISSIONS.RULES_MANAGE)
    const db = await connectDatabase()

    try {
      return await db.$transaction(async (tx: Tx) => {
        const row = await requireRow(tx, actor.tenantId, request.ruleId)

        if (row.version !== request.version) fault()

        const allowed: Record<TaxRuleStatus, readonly TaxRuleStatus[]> = {
          DRAFT: ['ACTIVE', 'ARCHIVED'],
          ACTIVE: ['SUSPENDED', 'EXPIRED', 'SUPERSEDED'],
          SUSPENDED: ['ACTIVE', 'EXPIRED', 'ARCHIVED'],
          EXPIRED: ['ARCHIVED'],
          SUPERSEDED: ['ARCHIVED'],
          ARCHIVED: []
        }

        if (!allowed[row.status].includes(request.status)) fault()

        if (request.status === 'ACTIVE') {
          await validateActivation(tx, actor.tenantId, row)
        }

        if (request.status === 'ARCHIVED') {
          const linked = await tx.taxRate.count({
            where: {
              tenantId: actor.tenantId,
              taxRuleId: row.id,
              status: { in: ['ACTIVE', 'APPROVED', 'SUSPENDED'] }
            }
          })

          const exempt = await tx.taxExemption.count({
            where: {
              tenantId: actor.tenantId,
              taxRuleId: row.id,
              status: { in: ['ACTIVE', 'PENDING_APPROVAL', 'SUSPENDED'] }
            }
          })

          if (linked || exempt) fault()
        }

        const now = new Date()

        const count = await tx.taxRule.updateMany({
          where: {
            id: row.id,
            tenantId: actor.tenantId,
            version: row.version,
            status: row.status
          },
          data: {
            status: request.status,
            version: { increment: 1 },
            updatedById: actor.userId,
            ...(request.status === 'ACTIVE' ? {
              activatedAt: now,
              approvedAt: row.approvedAt ?? now,
              approvedById: row.approvedById ?? actor.userId,
              approvalReference:
                nullable(request.approvalReference ?? null) ?? row.approvalReference
            } : {}),
            ...(request.status === 'SUSPENDED' ? { suspendedAt: now } : {}),
            ...(request.status === 'EXPIRED' ? { expiredAt: now } : {}),
            ...(request.status === 'SUPERSEDED' ? { supersededAt: now } : {}),
            ...(request.status === 'ARCHIVED' ? { archivedAt: now } : {})
          }
        })

        if (count.count !== 1) fault()

        return toRecord(await requireRow(tx, actor.tenantId, row.id))
      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      })
    } catch (error: unknown) {
      handle(error)
    }
  }
}

export const taxRulesService = new TaxRulesService()