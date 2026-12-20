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
  authorizeWarehouseOperation,
  WAREHOUSE_PERMISSIONS
} from '../warehouses/warehouses.permission-definitions'
import {
  normalizeProductName,
  normalizeProductCode
} from '../../../shared/contracts/products'
import { normalizeMoneyDigits } from '../../../shared/contracts/money-input'
import {
  isInventoryOverviewRequest,
  summarizeInventoryProduct,
  OVERVIEW_MAX_BALANCES
} from '../../../shared/contracts/inventory-overview'
import type {
  InventoryOverviewRequest,
  InventoryOverviewResult
} from '../../../shared/contracts/inventory-overview'
import { inventoryReadTenant, readInventoryPage } from './inventory.movements.service'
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

    const scopeMode = request.scopeMode ?? 'WAREHOUSE'

    if (scopeMode === 'BRANCH') {
      const warehouseActor = await authorizeWarehouseOperation(
        context,
        WAREHOUSE_PERMISSIONS.VIEW,
        request.legalEntityId,
        request.branchId
      )

      if (warehouseActor.tenantId !== tenantId) {
        throw new RpcFault('ACCESS_DENIED')
      }
    }

    let catalogIncluded = false

    try {
      const catalogActor = await authorizeProductOperation(
        context,
        PRODUCT_PERMISSIONS.VIEW
      )

      if (catalogActor.tenantId !== tenantId) {
        throw new RpcFault('ACCESS_DENIED')
      }

      catalogIncluded = true
    } catch (error: unknown) {
      if (!(error instanceof RpcFault) || error.code !== 'ACCESS_DENIED') {
        throw error
      }
    }

    const branchScope = {
      tenantId,
      legalEntityId: request.legalEntityId,
      branchId: request.branchId
    }

    const scope = {
      ...branchScope,
      ...(scopeMode === 'WAREHOUSE'
        ? { warehouseId: request.warehouseId }
        : {})
    }

    const history: Prisma.ProductWhereInput = {
      OR: [
        { stockBalances: { some: scope } },
        { stockMovements: { some: scope } }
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
                contains: normalizeProductCode(normalizeMoneyDigits(term))
              }
            }
          ]
        }
      : {}

    const visibility: Prisma.ProductWhereInput =
      catalogIncluded && request.filter !== 'REGISTERED'
        ? request.filter === 'UNREGISTERED'
          ? { AND: [activeCatalog, { NOT: history }] }
          : { OR: [activeCatalog, history] }
        : request.filter === 'UNREGISTERED'
          ? { id: { in: [] } }
          : history

    const where: Prisma.ProductWhereInput = {
      tenantId,
      AND: [visibility, search, { NOT: {
        status: 'ARCHIVED',
        stockMovements: { some: { ...scope, movementType: 'REVERSAL', reasonCode: 'OPENING_CORRECTION' } },
        stockBalances: { every: { status: 'CURRENT', onHandQuantityScaled: 0n, availableQuantityScaled: 0n,
          reservedQuantityScaled: 0n, quarantinedQuantityScaled: 0n, damagedQuantityScaled: 0n } }
      } }]
    }

    const db = await connectDatabase()

    return db.$transaction(
      async tx => {
        const anchor = await tx.warehouse.findFirst({
          where: {
            ...branchScope,
            id: request.warehouseId
          },
          select: { id: true }
        })

        if (!anchor) {
          throw new RpcFault('INVALID_REQUEST')
        }

        const { rows: products, total } = await readInventoryPage(
          request,
          (skip, take) => tx.product.findMany({
            where,
            orderBy: [
              { name: 'asc' },
              { code: 'asc' },
              { id: 'asc' }
            ],
            skip,
            take,
            select: {
              id: true,
              code: true,
              name: true,
              status: true,
              hasVariants: true,

              baseUnit: {
                select: {
                  id: true,
                  tenantId: true,
                  code: true,
                  name: true
                }
              }
            }
          }),
          () => tx.product.count({ where })
        )

        const productIds = products.map(row => row.id)
        const pageScope = { ...scope, productId: { in: productIds } }
        const balanceCounts = productIds.length === 0 ? [] : await tx.stockBalance.groupBy({
          by: ['productId'],
          where: pageScope,
          _count: { _all: true }
        })
        const movementCounts = productIds.length === 0 ? [] : await tx.stockMovement.groupBy({
          by: ['productId'],
          where: pageScope,
          _count: { _all: true }
        })

        const balanceCountByProduct = new Map(balanceCounts.map(row => [row.productId, row._count._all] as const))
        const movementCountByProduct = new Map(movementCounts.map(row => [row.productId, row._count._all] as const))
        const detailIds = balanceCounts.filter(row => row._count._all <= OVERVIEW_MAX_BALANCES)
          .map(row => row.productId)

        const balances = detailIds.length === 0 ? [] : await tx.stockBalance.findMany({
          where: { ...scope, productId: { in: detailIds } },
          select: {
            productId: true,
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
        })
        const balancesByProduct = new Map<string, typeof balances>()
        for (const row of balances) {
          const group = balancesByProduct.get(row.productId)
          if (group) group.push(row)
          else balancesByProduct.set(row.productId, [row])
        }

        const items = products.map(row => {
          const base = row.baseUnit

          const unit =
            base && (base.tenantId === null || base.tenantId === tenantId)
              ? {
                  id: base.id,
                  code: base.code,
                  name: base.name
                }
              : null

          const balanceCount = balanceCountByProduct.get(row.id) ?? 0
          const movementCount = movementCountByProduct.get(row.id) ?? 0

          return {
            ...branchScope,
            warehouseId:
              scopeMode === 'BRANCH' ? null : request.warehouseId,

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
              balancesByProduct.get(row.id) ?? []
            )
          }
        })

        return {
          items,
          page: request.page,
          pageSize: request.pageSize,
          total,
          totalPages: Math.ceil(total / request.pageSize),
          catalogIncluded,
          scopeMode
        }
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      }
    )
  }
}
