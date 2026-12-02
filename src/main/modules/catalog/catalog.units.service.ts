// src/main/modules/catalog/catalog.units.service.ts

import type { Prisma } from '../../../../generated/prisma/client'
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

function fail(code: CatalogRpcErrorCode): never {
  throw new RpcFault(code)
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
  }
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
    isReadOnly: true,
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

  return toUnit(value)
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
        (item) => toUnit(item)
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

    await authorizeCatalogOperation(context, CATALOG_PERMISSIONS.UNITS_MANAGE)
    fail('CATALOG_UNIT_READ_ONLY')
  }

  async update(
    context: RpcContext,
    request: CatalogUnitUpdateRequest
  ): Promise<CatalogUnit> {
    if (!isCatalogUnitUpdateRequest(request)) {
      fail('CATALOG_INVALID_REQUEST')
    }

    await authorizeCatalogOperation(context, CATALOG_PERMISSIONS.UNITS_MANAGE)
    fail('CATALOG_UNIT_READ_ONLY')
  }

  async changeStatus(
    context: RpcContext,
    request: CatalogStatusRequest
  ): Promise<CatalogUnit> {
    if (!isCatalogStatusRequest(request)) {
      fail('CATALOG_INVALID_REQUEST')
    }

    await authorizeCatalogOperation(context, CATALOG_PERMISSIONS.UNITS_MANAGE)
    fail('CATALOG_UNIT_READ_ONLY')
  }
}

export const catalogUnitsService = new CatalogUnitsService()
