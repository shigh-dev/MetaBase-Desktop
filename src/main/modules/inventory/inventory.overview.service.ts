// src/main/modules/inventory/inventory.overview.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'

import {
  authorizeProductOperation,
  PRODUCT_PERMISSIONS
} from '../products/products.permissions'

import {
  normalizeProductName,
  normalizeProductCode
} from '../../../shared/contracts/products'

import {
  normalizeMoneyDigits
} from '../../../shared/contracts/money-input'

import {
  isInventoryOverviewRequest,
  summarizeInventoryProduct,
  OVERVIEW_MAX_BALANCES
} from '../../../shared/contracts/inventory-overview'

import type {
  InventoryOverviewRequest,
  InventoryOverviewResult
} from '../../../shared/contracts/inventory-overview'

import {
  inventoryReadTenant
} from './inventory.movements.service'

import {
  authorizeInventoryOperation,
  INVENTORY_PERMISSIONS
} from './inventory.permission-definitions'

export const inventoryOverviewService = {
  async list(
    context: RpcContext,
    request: InventoryOverviewRequest
  ): Promise<InventoryOverviewResult> {
    if (!isInventoryOverviewRequest(request)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const tenantId = await inventoryReadTenant(context)

    const actor = await authorizeInventoryOperation(
      context,
      INVENTORY_PERMISSIONS.BALANCES_VIEW,
      request.legalEntityId,
      request.branchId
    )

    if (actor.tenantId !== tenantId) {
      throw new RpcFault('ACCESS_DENIED')
    }

    let catalogIncluded = false

    try {
      const catalogActor =
        await authorizeProductOperation(
          context,
          PRODUCT_PERMISSIONS.VIEW
        )

      if (catalogActor.tenantId !== tenantId) {
        throw new RpcFault('ACCESS_DENIED')
      }

      catalogIncluded = true
    } catch (error: unknown) {
      if (
        !(error instanceof RpcFault) ||
        error.code !== 'ACCESS_DENIED'
      ) {
        throw error
      }
    }

    const scope = {
      tenantId,
      legalEntityId: request.legalEntityId,
      branchId: request.branchId,
      warehouseId: request.warehouseId
    }

    const history: Prisma.ProductWhereInput = {
      OR: [
        {
          stockBalances: {
            some: scope
          }
        },
        {
          stockMovements: {
            some: scope
          }
        }
      ]
    }

    const activeCatalog: Prisma.ProductWhereInput = {
      status: 'ACTIVE',
      archivedAt: null,
      trackInventory: true,
      kind: 'STOCK_ITEM'
    }

    const term = request.search.trim()

    const search: Prisma.ProductWhereInput = term
      ? {
          OR: [
            {
              normalizedName: {
                contains: normalizeProductName(term)
              }
            },
            {
              code: {
                contains: normalizeProductCode(
                  normalizeMoneyDigits(term)
                )
              }
            }
          ]
        }
      : {}

    const visibility: Prisma.ProductWhereInput =
      catalogIncluded &&
      request.filter !== 'REGISTERED'
        ? request.filter === 'UNREGISTERED'
          ? {
              AND: [
                activeCatalog,
                { NOT: history }
              ]
            }
          : {
              OR: [
                activeCatalog,
                history
              ]
            }
        : request.filter === 'UNREGISTERED'
          ? {
              id: {
                in: []
              }
            }
          : history

    const where: Prisma.ProductWhereInput = {
      tenantId,
      AND: [
        visibility,
        search
      ]
    }

    const db = await connectDatabase()

    return db.$transaction(
      async tx => {
        const warehouse =
          await tx.warehouse.findFirst({
            where: {
              tenantId,
              legalEntityId: scope.legalEntityId,
              branchId: scope.branchId,
              id: scope.warehouseId
            },
            select: {
              id: true
            }
          })

        if (!warehouse) {
          throw new RpcFault('INVALID_REQUEST')
        }

        const total = await tx.product.count({
          where
        })

        const products = await tx.product.findMany({
          where,

          orderBy: [
            { name: 'asc' },
            { code: 'asc' },
            { id: 'asc' }
          ],

          skip:
            (request.page - 1) * request.pageSize,

          take: request.pageSize,

          select: {
            id: true,
            code: true,
            name: true,
            status: true,
            hasVariants: true,
            baseUnitId: true,

            baseUnit: {
              select: {
                id: true,
                tenantId: true,
                code: true,
                name: true
              }
            },

            _count: {
              select: {
                stockBalances: {
                  where: scope
                },
                stockMovements: {
                  where: scope
                }
              }
            },

            stockBalances: {
              where: scope,

              orderBy: {
                id: 'asc'
              },

              take: OVERVIEW_MAX_BALANCES,

              select: {
                unitId: true,
                status: true,
                quantityScale: true,
                onHandQuantityScaled: true,
                reservedQuantityScaled: true,
                availableQuantityScaled: true,
                quarantinedQuantityScaled: true,
                damagedQuantityScaled: true,
                sourceMovementCount: true
              }
            }
          }
        })

        const items = products.map(row => {
          const base = row.baseUnit

          const unit = base &&
            (
              base.tenantId === null ||
              base.tenantId === tenantId
            )
            ? {
                id: base.id,
                code: base.code,
                name: base.name
              }
            : null

          const balanceCount =
            row._count.stockBalances

          const movementCount =
            row._count.stockMovements

          return {
            ...scope,

            id: row.id,
            code: row.code,
            name: row.name,

            productStatus: row.status,
            hasVariants: row.hasVariants,

            unit,
            balanceCount,
            movementCount,

            summary: summarizeInventoryProduct(
              unit?.id ?? null,
              balanceCount,
              movementCount,
              row.stockBalances
            )
          }
        })

        return {
          items,
          page: request.page,
          pageSize: request.pageSize,
          total,
          totalPages: Math.ceil(
            total / request.pageSize
          ),
          catalogIncluded
        }
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable
      }
    )
  }
}