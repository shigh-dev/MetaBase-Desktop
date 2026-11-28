// src/main/modules/tax/tax.exemptions.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'

import {
  isTaxExemptionListRequest,
  isCreateTaxExemptionRequest,
  isUpdateTaxExemptionRequest,
  isChangeTaxExemptionStatusRequest
} from '../../../shared/contracts/tax'

import type {
  TaxExemptionValues,
  TaxExemptionDetailRecord,
  TaxExemptionListRequest,
  TaxExemptionListResult,
  CreateTaxExemptionRequest,
  UpdateTaxExemptionRequest,
  ChangeTaxExemptionStatusRequest,
  TaxExemptionStatus
} from '../../../shared/contracts/tax'

import { TAX_PERMISSIONS, authorizeTaxOperation } from './tax.permissions'

import {
  isRegisterTaxExemptionRequest,
  nextTaxPolicyCode
} from '../../../shared/contracts/tax-policy-entry'

import type { RegisterTaxExemptionRequest } from '../../../shared/contracts/tax-policy-entry'

type Tx = Prisma.TransactionClient

const include = {
  taxRule: { select: { name: true } },
  taxCategory: { select: { name: true } }
} as const satisfies Prisma.TaxExemptionInclude

type Row = Prisma.TaxExemptionGetPayload<{ include: typeof include }>

function conflict(): never {
  throw new RpcFault('INVALID_REQUEST')
}

function iso(value: Date | null): string | null {
  return value?.toISOString() ?? null
}

function optional(value: string | null): string | null {
  return value?.trim() || null
}

function fields(v: TaxExemptionValues) {
  return {
    legalEntityId: v.legalEntityId,
    taxRuleId: v.taxRuleId,
    taxCategoryId: v.taxCategoryId,
    partyId: v.partyId,
    productId: v.productId,
    code: v.code,
    name: v.name,
    description: optional(v.description),
    targetType: v.targetType,
    exemptionType: v.exemptionType,
    exemptPercentageBasisPoints: v.exemptPercentageBasisPoints,
    countryCode: v.countryCode,
    regionCode: v.regionCode,
    jurisdictionCode: v.jurisdictionCode,
    certificateNumber: optional(v.certificateNumber),
    certificateIssuer: optional(v.certificateIssuer),
    certificateReference: optional(v.certificateReference),
    legalReference: optional(v.legalReference),
    legalReferenceUrl: optional(v.legalReferenceUrl),
    reasonCode: optional(v.reasonCode),
    reasonDetail: optional(v.reasonDetail),
    requiresCertificate: v.requiresCertificate,
    priority: v.priority,
    effectiveFrom: new Date(v.effectiveFrom),
    effectiveUntil: v.effectiveUntil ? new Date(v.effectiveUntil) : null,
    certificateIssuedAt: v.certificateIssuedAt ? new Date(v.certificateIssuedAt) : null,
    certificateExpiresAt: v.certificateExpiresAt ? new Date(v.certificateExpiresAt) : null
  }
}

function toRecord(row: Row, productName: string | null): TaxExemptionDetailRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    legalEntityId: row.legalEntityId,
    taxRuleId: row.taxRuleId,
    taxCategoryId: row.taxCategoryId,
    partyId: row.partyId,
    productId: row.productId,
    code: row.code,
    name: row.name,
    description: row.description,
    targetType: row.targetType,
    exemptionType: row.exemptionType,
    status: row.status,
    exemptPercentageBasisPoints: row.exemptPercentageBasisPoints,
    countryCode: row.countryCode,
    regionCode: row.regionCode,
    jurisdictionCode: row.jurisdictionCode,
    certificateNumber: row.certificateNumber,
    certificateIssuer: row.certificateIssuer,
    certificateReference: row.certificateReference,
    legalReference: row.legalReference,
    legalReferenceUrl: row.legalReferenceUrl,
    reasonCode: row.reasonCode,
    reasonDetail: row.reasonDetail,
    requiresCertificate: row.requiresCertificate,
    priority: row.priority,
    effectiveFrom: row.effectiveFrom.toISOString(),
    effectiveUntil: iso(row.effectiveUntil),
    certificateIssuedAt: iso(row.certificateIssuedAt),
    certificateExpiresAt: iso(row.certificateExpiresAt),
    version: row.version,
    taxRuleName: row.taxRule?.name ?? null,
    taxCategoryName: row.taxCategory?.name ?? null,
    productName,
    isSystemProtected: row.isSystemProtected,
    approvedAt: iso(row.approvedAt),
    activatedAt: iso(row.activatedAt),
    suspendedAt: iso(row.suspendedAt),
    expiredAt: iso(row.expiredAt),
    revokedAt: iso(row.revokedAt),
    archivedAt: iso(row.archivedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }
}

async function requireRow(tx: Tx, tenantId: string, exemptionId: string): Promise<Row> {
  const row = await tx.taxExemption.findFirst({
    where: { tenantId, id: exemptionId },
    include
  })

  if (!row) conflict()

  return row
}

async function getProductName(
  tx: Tx,
  tenantId: string,
  productId: string | null
): Promise<string | null> {
  if (!productId) return null

  const product = await tx.product.findFirst({
    where: { tenantId, id: productId },
    select: { name: true }
  })

  return product?.name ?? null
}

async function checkRefs(tx: Tx, tenantId: string, v: TaxExemptionValues): Promise<void> {
  if (v.legalEntityId) {
    const entity = await tx.legalEntity.findFirst({
      where: {
        tenantId,
        id: v.legalEntityId,
        status: 'ACTIVE',
        archivedAt: null
      },
      select: { id: true }
    })

    if (!entity) conflict()
  }

  if (v.taxRuleId) {
    const rule = await tx.taxRule.findFirst({
      where: {
        tenantId,
        id: v.taxRuleId,
        status: { notIn: ['ARCHIVED', 'SUPERSEDED', 'EXPIRED'] }
      },
      select: { taxCategoryId: true, legalEntityId: true }
    })

    if (
      !rule ||
      (v.taxCategoryId && v.taxCategoryId !== rule.taxCategoryId) ||
      (rule.legalEntityId && v.legalEntityId !== rule.legalEntityId)
    )
      conflict()
  }

  if (
    v.taxCategoryId &&
    !(await tx.taxCategory.findFirst({
      where: { tenantId, id: v.taxCategoryId, status: 'ACTIVE' },
      select: { id: true }
    }))
  )
    conflict()

  if (
    v.productId &&
    !(await tx.product.findFirst({
      where: { tenantId, id: v.productId, status: 'ACTIVE' },
      select: { id: true }
    }))
  )
    conflict()

  if (
    v.partyId &&
    !(await tx.party.findFirst({
      where: { tenantId, id: v.partyId },
      select: { id: true }
    }))
  )
    conflict()

  if (v.requiresCertificate && !v.certificateNumber) conflict()
}

function handle(error: unknown): never {
  if (error instanceof RpcFault) throw error

  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    ['P2002', 'P2003', 'P2025', 'P2034'].includes(error.code)
  )
    conflict()

  throw error
}

export class TaxExemptionsService {
  async list(context: RpcContext, req: TaxExemptionListRequest): Promise<TaxExemptionListResult> {
    if (!isTaxExemptionListRequest(req)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const actor = await authorizeTaxOperation(context, TAX_PERMISSIONS.EXEMPTIONS_VIEW)
    const db = await connectDatabase()
    const search = req.search?.trim()

    const where: Prisma.TaxExemptionWhereInput = {
      tenantId: actor.tenantId,
      ...(req.taxRuleId ? { taxRuleId: req.taxRuleId } : {}),
      ...(req.status && req.status !== 'ALL' ? { status: req.status } : {}),
      ...(search
        ? {
            OR: [
              { code: { contains: search } },
              { name: { contains: search } },
              { certificateNumber: { contains: search } }
            ]
          }
        : {})
    }

    const [total, rows] = await db.$transaction([
      db.taxExemption.count({ where }),
      db.taxExemption.findMany({
        where,
        include,
        orderBy: [{ priority: 'desc' }, { name: 'asc' }, { id: 'asc' }],
        skip: (req.page - 1) * req.pageSize,
        take: req.pageSize
      })
    ])

    const productIds = [
      ...new Set(rows.map((row) => row.productId).filter((v): v is string => v !== null))
    ]

    const products = productIds.length
      ? await db.product.findMany({
          where: {
            tenantId: actor.tenantId,
            id: { in: productIds }
          },
          select: { id: true, name: true }
        })
      : []

    const names = new Map(products.map((product) => [product.id, product.name]))

    return {
      page: req.page,
      pageSize: req.pageSize,
      total,
      items: rows.map((row) =>
        toRecord(row, row.productId ? (names.get(row.productId) ?? null) : null)
      )
    }
  }

  async create(
    context: RpcContext,
    req: CreateTaxExemptionRequest
  ): Promise<TaxExemptionDetailRecord> {
    if (!isCreateTaxExemptionRequest(req)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    return this.createRecord(context, req)
  }

  async register(
    context: RpcContext,
    req: RegisterTaxExemptionRequest
  ): Promise<TaxExemptionDetailRecord> {
    if (!isRegisterTaxExemptionRequest(req)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    return this.createRecord(context, req)
  }

  private async createRecord(
    context: RpcContext,
    req: CreateTaxExemptionRequest | RegisterTaxExemptionRequest
  ): Promise<TaxExemptionDetailRecord> {
    const actor = await authorizeTaxOperation(context, TAX_PERMISSIONS.EXEMPTIONS_MANAGE)
    const db = await connectDatabase()

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          let values: CreateTaxExemptionRequest

          if ('code' in req) {
            values = req
          } else {
            const codes = await tx.taxExemption.findMany({
              where: {
                tenantId: actor.tenantId,
                code: { startsWith: 'TXE-' }
              },
              select: { code: true }
            })

            const code = nextTaxPolicyCode(
              'TXE',
              codes.map((row) => row.code)
            )

            if (code === null) throw new RpcFault('CONFLICT')

            values = { ...req, code }
          }

          if (!isCreateTaxExemptionRequest(values)) {
            throw new RpcFault('INVALID_PAYLOAD')
          }

          await checkRefs(tx, actor.tenantId, values)

          const row = await tx.taxExemption.create({
            data: {
              tenantId: actor.tenantId,
              ...fields(values),
              status: 'DRAFT',
              createdById: actor.userId,
              updatedById: actor.userId,
              originDeviceId: actor.deviceId
            },
            include
          })

          return toRecord(row, await getProductName(tx, actor.tenantId, row.productId))
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error: unknown) {
      handle(error)
    }
  }

  async update(
    context: RpcContext,
    req: UpdateTaxExemptionRequest
  ): Promise<TaxExemptionDetailRecord> {
    if (!isUpdateTaxExemptionRequest(req)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const actor = await authorizeTaxOperation(context, TAX_PERMISSIONS.EXEMPTIONS_MANAGE)
    const db = await connectDatabase()

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          const before = await requireRow(tx, actor.tenantId, req.exemptionId)

          if (
            before.isSystemProtected ||
            before.status !== 'DRAFT' ||
            before.version !== req.version
          )
            conflict()

          await checkRefs(tx, actor.tenantId, req)

          const count = await tx.taxExemption.updateMany({
            where: {
              id: before.id,
              tenantId: actor.tenantId,
              status: 'DRAFT',
              version: req.version
            },
            data: {
              ...fields(req),
              version: { increment: 1 },
              updatedById: actor.userId
            }
          })

          if (count.count !== 1) conflict()

          const row = await requireRow(tx, actor.tenantId, before.id)

          return toRecord(row, await getProductName(tx, actor.tenantId, row.productId))
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error: unknown) {
      handle(error)
    }
  }

  async changeStatus(
    context: RpcContext,
    req: ChangeTaxExemptionStatusRequest
  ): Promise<TaxExemptionDetailRecord> {
    if (!isChangeTaxExemptionStatusRequest(req)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const actor = await authorizeTaxOperation(context, TAX_PERMISSIONS.EXEMPTIONS_MANAGE)
    const db = await connectDatabase()

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          const row = await requireRow(tx, actor.tenantId, req.exemptionId)

          if (row.version !== req.version || row.isSystemProtected) conflict()

          const transitions: Record<TaxExemptionStatus, readonly TaxExemptionStatus[]> = {
            DRAFT: ['PENDING_APPROVAL', 'ARCHIVED'],
            PENDING_APPROVAL: ['ACTIVE', 'REVOKED'],
            ACTIVE: ['SUSPENDED', 'EXPIRED', 'REVOKED'],
            SUSPENDED: ['ACTIVE', 'EXPIRED', 'REVOKED'],
            EXPIRED: ['ARCHIVED'],
            REVOKED: ['ARCHIVED'],
            ARCHIVED: []
          }

          if (!transitions[row.status].includes(req.status)) conflict()

          const now = new Date()

          if (req.status === 'ACTIVE') {
            if (
              row.effectiveFrom > now ||
              (row.effectiveUntil && row.effectiveUntil <= now) ||
              (row.certificateExpiresAt && row.certificateExpiresAt <= now) ||
              (row.certificateIssuedAt && row.certificateIssuedAt > now) ||
              (row.requiresCertificate && !row.certificateNumber)
            )
              conflict()

            await checkRefs(tx, actor.tenantId, {
              ...row,
              effectiveFrom: row.effectiveFrom.toISOString(),
              effectiveUntil: iso(row.effectiveUntil),
              certificateIssuedAt: iso(row.certificateIssuedAt),
              certificateExpiresAt: iso(row.certificateExpiresAt)
            })

            if (row.taxRuleId) {
              const rule = await tx.taxRule.findFirst({
                where: {
                  tenantId: actor.tenantId,
                  id: row.taxRuleId,
                  status: 'ACTIVE'
                },
                select: { id: true }
              })

              if (!rule) conflict()
            }
          }

          const count = await tx.taxExemption.updateMany({
            where: {
              id: row.id,
              tenantId: actor.tenantId,
              version: row.version,
              status: row.status
            },
            data: {
              status: req.status,
              version: { increment: 1 },
              updatedById: actor.userId,
              ...(req.status === 'ACTIVE'
                ? {
                    approvedById: row.approvedById ?? actor.userId,
                    approvedAt: row.approvedAt ?? now,
                    approvalReference: req.approvalReference?.trim() || row.approvalReference,
                    activatedAt: now
                  }
                : {}),
              ...(req.status === 'SUSPENDED' ? { suspendedAt: now } : {}),
              ...(req.status === 'EXPIRED' ? { expiredAt: now } : {}),
              ...(req.status === 'REVOKED' ? { revokedAt: now } : {}),
              ...(req.status === 'ARCHIVED' ? { archivedAt: now } : {})
            }
          })

          if (count.count !== 1) conflict()

          const updated = await requireRow(tx, actor.tenantId, row.id)

          return toRecord(updated, await getProductName(tx, actor.tenantId, updated.productId))
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error: unknown) {
      handle(error)
    }
  }
}

export const taxExemptionsService = new TaxExemptionsService()
