// src/main/modules/catalog/catalog.units.service.ts

import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { CatalogRpcErrorCode } from '../../../shared/contracts/rpc'

import {
  CATALOG_PERMISSIONS,
  normalizeCatalogName,
  isCatalogUnitListRequest,
  isCatalogIdRequest,
  isCatalogUnitCreateRequest,
  isCatalogUnitUpdateRequest,
  isCatalogStatusRequest
} from '../../../shared/contracts/catalog'

import type {
  CatalogUnit,
  CatalogUnitCreateRequest,
  CatalogUnitUpdateRequest,
  CatalogUnitListRequest,
  CatalogIdRequest,
  CatalogListResult,
  CatalogStatusRequest
} from '../../../shared/contracts/catalog'

import {
  authorizeCatalogOperation
} from './catalog.permissions'

type Transaction = Prisma.TransactionClient

function fail(code: CatalogRpcErrorCode): never {
  throw new RpcFault(code)
}

function handleWriteError(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError
  ) {
    if (error.code === 'P2002') {
      fail('CATALOG_DUPLICATE_VALUE')
    }

    if (error.code === 'P2034') {
      fail('CATALOG_CONCURRENT_MODIFICATION')
    }
  }

  throw error
}

function toUnit(
  value: {
    id: string
    tenantId: string | null
    ownerKey: string
    code: string
    name: string
    pluralName: string | null
    shortName: string | null
    symbol: string | null
    description: string | null
    dimension: CatalogUnit['dimension']
    system: CatalogUnit['system']
    status: CatalogUnit['status']
    isStandard: boolean
    isSystemProtected: boolean
    allowsFractionalQuantity: boolean
    quantityScale: number
    sortOrder: number
    version: number
    createdAt: Date
    updatedAt: Date
  },
  tenantId: string
): CatalogUnit {
  return {
    id: value.id,
    tenantId: value.tenantId,
    ownerKey: value.ownerKey,
    code: value.code,
    name: value.name,
    pluralName: value.pluralName,
    shortName: value.shortName,
    symbol: value.symbol,
    description: value.description,
    dimension: value.dimension,
    system: value.system,
    status: value.status,
    isStandard: value.isStandard,
    isSystemProtected: value.isSystemProtected,
    isReadOnly:
      value.tenantId !== tenantId ||
      value.ownerKey !== tenantId ||
      value.isSystemProtected ||
      value.isStandard,
    allowsFractionalQuantity:
      value.allowsFractionalQuantity,
    quantityScale: value.quantityScale,
    sortOrder: value.sortOrder,
    version: value.version,
    createdAt: value.createdAt.toISOString(),
    updatedAt: value.updatedAt.toISOString()
  }
}

function visibleUnitsWhere(
  tenantId: string
): Prisma.UnitWhereInput {
  return {
    OR: [
      {
        tenantId,
        ownerKey: tenantId
      },
      {
        tenantId: null
      }
    ]
  }
}

async function findUnit(
  tenantId: string,
  id: string
): Promise<CatalogUnit> {
  const db = await connectDatabase()

  const value = await db.unit.findFirst({
    where: {
      id,
      AND: [
        visibleUnitsWhere(tenantId)
      ]
    }
  })

  if (!value) {
    fail('CATALOG_UNIT_NOT_FOUND')
  }

  return toUnit(value, tenantId)
}

async function loadEditableUnit(
  tx: Transaction,
  tenantId: string,
  id: string
) {
  const unit = await tx.unit.findFirst({
    where: {
      id,
      tenantId,
      ownerKey: tenantId
    }
  })

  if (
    !unit ||
    unit.isSystemProtected ||
    unit.isStandard ||
    unit.status === 'ARCHIVED'
  ) {
    fail('CATALOG_UNIT_READ_ONLY')
  }

  return unit
}

async function isUnitReferenced(
  tx: Transaction,
  ownerKey: string,
  unitId: string
): Promise<boolean> {
  const [
    productCount,
    productUnitCount,
    conversionCount,
    stockMovementCount
  ] = await Promise.all([
    tx.product.count({
      where: {
        baseUnitId: unitId
      }
    }),

    tx.productUnit.count({
      where: {
        unitOwnerKey: ownerKey,
        unitId
      }
    }),

    tx.unitConversion.count({
      where: {
        OR: [
          {
            fromUnitOwnerKey: ownerKey,
            fromUnitId: unitId
          },
          {
            toUnitOwnerKey: ownerKey,
            toUnitId: unitId
          }
        ]
      }
    }),

    tx.stockMovement.count({
      where: {
        unitId
      }
    })
  ])

  return (
    productCount > 0 ||
    productUnitCount > 0 ||
    conversionCount > 0 ||
    stockMovementCount > 0
  )
}

async function ensureNoGlobalCodeConflict(
  tx: Transaction,
  code: string
): Promise<void> {
  const global = await tx.unit.findFirst({
    where: {
      tenantId: null,
      code,
      status: {
        not: 'ARCHIVED'
      }
    },
    select: {
      id: true
    }
  })

  if (global) {
    fail('CATALOG_GLOBAL_UNIT_CODE_RESERVED')
  }
}

export class CatalogUnitsService {
  async list(
    context: RpcContext,
    request: CatalogUnitListRequest
  ): Promise<CatalogListResult<CatalogUnit>> {
    if (!isCatalogUnitListRequest(request)) {
      fail('CATALOG_INVALID_REQUEST')
    }

    const actor = await authorizeCatalogOperation(
      context,
      CATALOG_PERMISSIONS.VIEW
    )

    const db = await connectDatabase()
    const search = request.search?.trim()

    const where: Prisma.UnitWhereInput = {
      AND: [
        visibleUnitsWhere(actor.tenantId)
      ],
      ...(request.status &&
      request.status !== 'ALL'
        ? {
            status: request.status
          }
        : {}),
      ...(request.dimension
        ? {
            dimension: request.dimension
          }
        : {}),
      ...(request.system
        ? {
            system: request.system
          }
        : {}),
      ...(search
        ? {
            OR: [
              {
                code: {
                  contains: search.toUpperCase()
                }
              },
              {
                normalizedName: {
                  contains: normalizeCatalogName(search)
                }
              },
              {
                name: {
                  contains: search
                }
              }
            ]
          }
        : {})
    }

    const [items, total] = await Promise.all([
      db.unit.findMany({
        where,
        orderBy: [
          { sortOrder: 'asc' },
          { name: 'asc' },
          { id: 'asc' }
        ],
        skip:
          (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),

      db.unit.count({
        where
      })
    ])

    return {
      items: items.map(
        (item) => toUnit(item, actor.tenantId)
      ),
      total,
      page: request.page,
      pageSize: request.pageSize
    }
  }

  async get(
    context: RpcContext,
    request: CatalogIdRequest
  ): Promise<CatalogUnit> {
    if (!isCatalogIdRequest(request)) {
      fail('CATALOG_INVALID_REQUEST')
    }

    const actor = await authorizeCatalogOperation(
      context,
      CATALOG_PERMISSIONS.VIEW
    )

    return findUnit(
      actor.tenantId,
      request.id
    )
  }

  async create(
    context: RpcContext,
    request: CatalogUnitCreateRequest
  ): Promise<CatalogUnit> {
    if (!isCatalogUnitCreateRequest(request)) {
      fail('CATALOG_INVALID_REQUEST')
    }

    const actor = await authorizeCatalogOperation(
      context,
      CATALOG_PERMISSIONS.UNITS_MANAGE
    )

    const db = await connectDatabase()

    try {
      const id = await db.$transaction(
        async (tx) => {
          await ensureNoGlobalCodeConflict(
            tx,
            request.code
          )

          const unit = await tx.unit.create({
            data: {
              tenantId: actor.tenantId,
              ownerKey: actor.tenantId,
              code: request.code,
              name: request.name.trim(),
              normalizedName:
                normalizeCatalogName(request.name),
              pluralName:
                request.pluralName?.trim() ?? null,
              shortName:
                request.shortName?.trim() ?? null,
              symbol:
                request.symbol?.trim() ?? null,
              description:
                request.description?.trim() ?? null,
              dimension: request.dimension,
              system: request.system,
              status: 'ACTIVE',
              isStandard: false,
              isSystemProtected: false,
              allowsFractionalQuantity:
                request.allowsFractionalQuantity,
              quantityScale: request.quantityScale,
              sortOrder: request.sortOrder,
              createdById: actor.userId,
              updatedById: actor.userId,
              originDeviceId: actor.deviceId,
              activatedAt: new Date()
            }
          })

          return unit.id
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable
        }
      )

      return findUnit(actor.tenantId, id)
    } catch (error) {
      handleWriteError(error)
    }
  }

  async update(
    context: RpcContext,
    request: CatalogUnitUpdateRequest
  ): Promise<CatalogUnit> {
    if (!isCatalogUnitUpdateRequest(request)) {
      fail('CATALOG_INVALID_REQUEST')
    }

    const actor = await authorizeCatalogOperation(
      context,
      CATALOG_PERMISSIONS.UNITS_MANAGE
    )

    const db = await connectDatabase()

    try {
      await db.$transaction(
        async (tx) => {
          const current = await loadEditableUnit(
            tx,
            actor.tenantId,
            request.id
          )

          if (current.version !== request.version) {
            fail('CATALOG_VERSION_CONFLICT')
          }

          const changesSensitiveFields =
            current.code !== request.code ||
            current.dimension !== request.dimension ||
            current.system !== request.system ||
            current.quantityScale !== request.quantityScale ||
            current.allowsFractionalQuantity !==
              request.allowsFractionalQuantity

          if (
            changesSensitiveFields &&
            await isUnitReferenced(
              tx,
              current.ownerKey,
              current.id
            )
          ) {
            fail('CATALOG_UNIT_IN_USE')
          }

          await ensureNoGlobalCodeConflict(
            tx,
            request.code
          )

          const updated = await tx.unit.updateMany({
            where: {
              id: current.id,
              tenantId: actor.tenantId,
              ownerKey: actor.tenantId,
              version: request.version,
              isSystemProtected: false,
              isStandard: false,
              status: {
                not: 'ARCHIVED'
              }
            },
            data: {
              code: request.code,
              name: request.name.trim(),
              normalizedName:
                normalizeCatalogName(request.name),
              pluralName:
                request.pluralName?.trim() ?? null,
              shortName:
                request.shortName?.trim() ?? null,
              symbol:
                request.symbol?.trim() ?? null,
              description:
                request.description?.trim() ?? null,
              dimension: request.dimension,
              system: request.system,
              allowsFractionalQuantity:
                request.allowsFractionalQuantity,
              quantityScale: request.quantityScale,
              sortOrder: request.sortOrder,
              updatedById: actor.userId,
              version: {
                increment: 1
              }
            }
          })

          if (updated.count !== 1) {
            fail('CATALOG_VERSION_CONFLICT')
          }
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable
        }
      )

      return findUnit(
        actor.tenantId,
        request.id
      )
    } catch (error) {
      handleWriteError(error)
    }
  }

  async changeStatus(
    context: RpcContext,
    request: CatalogStatusRequest
  ): Promise<CatalogUnit> {
    if (!isCatalogStatusRequest(request)) {
      fail('CATALOG_INVALID_REQUEST')
    }

    const actor = await authorizeCatalogOperation(
      context,
      CATALOG_PERMISSIONS.UNITS_MANAGE
    )

    const db = await connectDatabase()

    try {
      await db.$transaction(
        async (tx) => {
          const current = await loadEditableUnit(
            tx,
            actor.tenantId,
            request.id
          )

          if (current.version !== request.version) {
            fail('CATALOG_VERSION_CONFLICT')
          }

          if (current.status === request.status) {
            return
          }

          if (
            request.status !== 'ACTIVE' &&
            await isUnitReferenced(
              tx,
              current.ownerKey,
              current.id
            )
          ) {
            fail('CATALOG_UNIT_IN_USE')
          }

          const now = new Date()

          const updated = await tx.unit.updateMany({
            where: {
              id: current.id,
              tenantId: actor.tenantId,
              ownerKey: actor.tenantId,
              version: request.version,
              isSystemProtected: false,
              isStandard: false,
              status: {
                not: 'ARCHIVED'
              }
            },
            data: {
              status: request.status,
              activatedAt:
                request.status === 'ACTIVE'
                  ? now
                  : current.activatedAt,
              deactivatedAt:
                request.status === 'INACTIVE'
                  ? now
                  : current.deactivatedAt,
              archivedAt:
                request.status === 'ARCHIVED'
                  ? now
                  : null,
              updatedById: actor.userId,
              version: {
                increment: 1
              }
            }
          })

          if (updated.count !== 1) {
            fail('CATALOG_VERSION_CONFLICT')
          }
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable
        }
      )

      return findUnit(
        actor.tenantId,
        request.id
      )
    } catch (error) {
      handleWriteError(error)
    }
  }
}

export const catalogUnitsService =
  new CatalogUnitsService()