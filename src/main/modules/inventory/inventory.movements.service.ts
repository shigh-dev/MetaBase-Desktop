// src/main/modules/inventory/inventory.movements.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authSessionService } from '../auth/auth.session'
import {
  isStockMovementIdRequest,
  isStockMovementListRequest
} from '../../../shared/contracts/stock-movements'
import type {
  StockMovementIdRequest,
  StockMovementListRequest,
  StockMovementListResult,
  StockMovementRecord
} from '../../../shared/contracts/stock-movements'
import { normalizeProductName, normalizeProductCode } from '../../../shared/contracts/products'
import { normalizeMoneyDigits } from '../../../shared/contracts/money-input'
import {
  authorizeInventoryOperation,
  INVENTORY_PERMISSIONS
} from './inventory.permission-definitions'
import { movementSelect, movementToRecord } from './inventory.movements.data'

const readSelect = {
  ...movementSelect,

  product: {
    select: {
      name: true,
      code: true
    }
  },

  variant: {
    select: {
      name: true,
      displayName: true,
      isDefault: true
    }
  },

  unit: {
    select: {
      tenantId: true,
      code: true,
      name: true
    }
  }
} as const satisfies Prisma.StockMovementSelect

type ReadRow = Prisma.StockMovementGetPayload<{
  select: typeof readSelect
}>

function toReadRecord(row: ReadRow): StockMovementRecord {
  const unit = row.unit.tenantId === null || row.unit.tenantId === row.tenantId ? row.unit : null

  return {
    ...movementToRecord(row),

    display: {
      productName: row.product.name,
      productCode: row.product.code,

      variantName: row.variant.isDefault ? null : row.variant.displayName || row.variant.name,

      unitCode: unit?.code ?? null,
      unitName: unit?.name ?? null
    }
  }
}

export async function inventoryReadTenant(context: RpcContext): Promise<string> {
  if (context.principal.kind !== 'session') {
    throw new RpcFault('ACCESS_DENIED')
  }

  const principal = context.principal

  const session = await authSessionService.requireAuthenticated(context.senderId)

  if (
    session.userId !== principal.userId ||
    session.tenantId !== principal.tenantId ||
    session.deviceId !== principal.deviceId ||
    session.sessionId !== principal.sessionId
  ) {
    throw new RpcFault('ACCESS_DENIED')
  }

  return principal.tenantId
}

export async function readInventoryPage<T>(
  input: { readonly page: number; readonly pageSize: number },
  readRows: (offset: number, limit: number) => PromiseLike<T[]>,
  readTotal: () => PromiseLike<number>
): Promise<{ rows: T[]; total: number }> {
  const offset = (input.page - 1) * input.pageSize
  const rows = await readRows(offset, input.pageSize)
  const total = rows.length < input.pageSize && (offset === 0 || rows.length > 0)
    ? offset + rows.length
    : await readTotal()

  if (!Number.isSafeInteger(total) || total < 0 ||
    rows.length !== Math.min(input.pageSize, Math.max(0, total - offset))) {
    throw new RpcFault('CONFLICT')
  }

  return { rows, total }
}

export const inventoryMovementsService = {
  async list(
    context: RpcContext,
    input: StockMovementListRequest
  ): Promise<StockMovementListResult> {
    if (!isStockMovementListRequest(input)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const tenantId = await inventoryReadTenant(context)

    const actor = await authorizeInventoryOperation(
      context,
      INVENTORY_PERMISSIONS.MOVEMENTS_VIEW,
      input.legalEntityId,
      input.branchId
    )

    if (actor.tenantId !== tenantId) {
      throw new RpcFault('ACCESS_DENIED')
    }

    const db = await connectDatabase()

    const scope = {
      tenantId,
      legalEntityId: input.legalEntityId,
      branchId: input.branchId,
      warehouseId: input.warehouseId
    }

    const term = input.search?.trim() ?? ''

    const where: Prisma.StockMovementWhereInput = {
      ...scope,

      ...(input.productId ? { productId: input.productId } : {}),

      ...(input.productVariantId ? { productVariantId: input.productVariantId } : {}),

      ...(input.movementType ? { movementType: input.movementType } : {}),

      ...(input.sourceType ? { sourceType: input.sourceType } : {}),

      ...(input.direction
        ? {
            baseQuantityDeltaScaled: input.direction === 'IN' ? { gt: 0n } : { lt: 0n }
          }
        : {}),

      ...(term
        ? {
            product: {
              is: {
                tenantId,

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
            }
          }
        : {}),

      ...(input.from || input.through
        ? {
            postedAt: {
              ...(input.from ? { gte: new Date(input.from) } : {}),

              ...(input.through ? { lte: new Date(input.through) } : {})
            }
          }
        : {})
    }

    return db.$transaction(
      async (tx) => {
        const warehouse = await tx.warehouse.findFirst({
          where: {
            tenantId,
            legalEntityId: input.legalEntityId,
            branchId: input.branchId,
            id: input.warehouseId
          },

          select: {
            id: true
          }
        })

        if (!warehouse) {
          throw new RpcFault('INVALID_REQUEST')
        }

        const { rows, total } = await readInventoryPage(
          input,
          (skip, take) => tx.stockMovement.findMany({
            where,
            select: readSelect,
            orderBy: [{ postedAt: 'desc' }, { id: 'desc' }],
            skip,
            take
          }),
          () => tx.stockMovement.count({ where })
        )

        return {
          items: rows.map(toReadRecord),
          page: input.page,
          pageSize: input.pageSize,
          total,
          totalPages: Math.ceil(total / input.pageSize)
        }
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      }
    )
  },

  async get(
    context: RpcContext,
    input: StockMovementIdRequest
  ): Promise<StockMovementRecord | null> {
    if (!isStockMovementIdRequest(input)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const tenantId = await inventoryReadTenant(context)

    const db = await connectDatabase()

    const row = await db.stockMovement.findFirst({
      where: {
        tenantId,
        id: input.movementId
      },

      select: readSelect
    })

    if (!row) return null

    try {
      const actor = await authorizeInventoryOperation(
        context,
        INVENTORY_PERMISSIONS.MOVEMENTS_VIEW,
        row.legalEntityId,
        row.branchId
      )

      if (actor.tenantId !== tenantId) {
        return null
      }
    } catch (error: unknown) {
      if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') {
        return null
      }

      throw error
    }

    return toReadRecord(row)
  }
}
