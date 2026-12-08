// src/main/modules/inventory/inventory.counts.service.ts
import { OperationFault } from '../../platform/ipc/operation-fault'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS } from '../accounting/accounting.access'
import { authorizeOpeningAccounting } from './inventory.opening.valuation'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'

import {
  isStockCountListRequest,
  isStockCountIdRequest,
  isStockCountLineListRequest
} from '../../../shared/contracts/stock-adjustments-counts'

import type {
  StockCountListRequest,
  StockCountIdRequest,
  StockCountLineListRequest,
  StockCountListResult,
  StockCountLineListResult,
  StockCountRecord
} from '../../../shared/contracts/stock-adjustments-counts'

import {
  isInventoryCountCreateRequest,
  isInventoryCountVersionRequest,
  isInventoryCountMeasureRequest,
  isInventoryCountReviewRequest
} from '../../../shared/contracts/inventory-count-workflow'

import type {
  InventoryCountCreateRequest,
  InventoryCountVersionRequest,
  InventoryCountMeasureRequest,
  InventoryCountReviewRequest
} from '../../../shared/contracts/inventory-count-workflow'

import { AUTO_COUNT_CODE, nextCountCode } from '../../../shared/contracts/inventory-count-policy'

import { inventoryReadTenant, readInventoryPage } from './inventory.movements.service'

import {
  authorizeInventoryOperation,
  INVENTORY_PERMISSIONS
} from './inventory.permission-definitions'

import type { AuthorizedInventoryActor } from './inventory.permission-definitions'

import {
  countSelect,
  countLineSelect,
  countToRecord,
  countLineToRecord
} from './inventory.counts.data'

import { measureInventoryCountLine, reviewInventoryCountLine } from './inventory.counts.lines'

import {
  createInventoryCount,
  startInventoryCount,
  submitInventoryCount,
  approveInventoryCount,
  postInventoryCount
} from './inventory.counts.workflow'

async function scopedCountActor(
  context: RpcContext,
  tenantId: string,
  legalEntityId: string,
  branchId: string,
  permission: typeof INVENTORY_PERMISSIONS.COUNTS_VIEW | typeof INVENTORY_PERMISSIONS.COUNTS_MANAGE
): Promise<AuthorizedInventoryActor> {
  const actor = await authorizeInventoryOperation(context, permission, legalEntityId, branchId)

  if (actor.tenantId !== tenantId) {
    throw new RpcFault('ACCESS_DENIED')
  }

  return actor
}

async function readCountForScope(
  context: RpcContext,
  countId: string,
  permission: typeof INVENTORY_PERMISSIONS.COUNTS_VIEW | typeof INVENTORY_PERMISSIONS.COUNTS_MANAGE
) {
  const tenantId = await inventoryReadTenant(context)
  const db = await connectDatabase()

  const count = await db.stockCount.findFirst({
    where: {
      tenantId,
      id: countId
    },
    select: countSelect
  })

  if (!count) return null

  await scopedCountActor(context, tenantId, count.legalEntityId, count.branchId, permission)

  return count
}

async function mutateCount(
  context: RpcContext,
  input: InventoryCountVersionRequest,

  operation: 'START' | 'SUBMIT' | 'APPROVE' | 'POST' | 'MEASURE' | 'REVIEW',

  detail?: InventoryCountMeasureRequest | InventoryCountReviewRequest
): Promise<StockCountRecord> {
  const count = await readCountForScope(context, input.countId, INVENTORY_PERMISSIONS.COUNTS_MANAGE)

  if (!count) {
    throw new RpcFault('INVALID_REQUEST')
  }

  const actor = await scopedCountActor(
    context,
    count.tenantId,
    count.legalEntityId,
    count.branchId,
    INVENTORY_PERMISSIONS.COUNTS_MANAGE
  )

  if (operation === 'APPROVE' || operation === 'POST') {
    if (count.type === 'OPENING') await authorizeOpeningAccounting(context, actor, count.legalEntityId, false)
    await authorizeInventoryOperation(
      context,
      INVENTORY_PERMISSIONS.APPROVAL_APPLY,
      count.legalEntityId,
      count.branchId
    )
  }

  if (operation === 'POST') {
    await authorizeInventoryOperation(
      context,
      INVENTORY_PERMISSIONS.ADJUSTMENTS_MANAGE,
      count.legalEntityId,
      count.branchId
    )

    await authorizeInventoryOperation(
      context,
      INVENTORY_PERMISSIONS.MOVEMENTS_POST,
      count.legalEntityId,
      count.branchId
    )
  }

  const db = await connectDatabase()

  try {
    return await db.$transaction(
      async (tx) => {
        const current = await tx.stockCount.findFirst({
          where: {
            tenantId: actor.tenantId,
            legalEntityId: count.legalEntityId,
            branchId: count.branchId,
            warehouseId: count.warehouseId,
            id: input.countId,
            version: input.version
          }
        })

        if (!current) {
          throw new RpcFault('CONFLICT')
        }

        if (operation === 'START') {
          return startInventoryCount(tx, actor, current)
        }

        if (operation === 'SUBMIT') {
          return submitInventoryCount(tx, actor, current)
        }

        if (operation === 'APPROVE') {
          return approveInventoryCount(tx, actor, current)
        }

        if (operation === 'POST') {
          return postInventoryCount(tx, actor, current)
        }

        if (operation === 'MEASURE' && detail && 'measurement' in detail) {
          return measureInventoryCountLine(tx, actor, current, detail)
        }

        if (operation === 'REVIEW' && detail && 'lineId' in detail) {
          return reviewInventoryCountLine(tx, actor, current, detail)
        }

        throw new RpcFault('INVALID_REQUEST')
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      }
    )
  } catch (error: unknown) {
    if (error instanceof OperationFault) console.error('[MetaBase] Opening inventory failed:', { requestId: context.requestId, code: error.code, reason: error.reason })
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      ['P2002', 'P2034'].includes(error.code)
    ) {
      throw new RpcFault('CONFLICT')
    }

    throw error
  }
}

export const inventoryCountsService = {
  async list(context: RpcContext, input: StockCountListRequest): Promise<StockCountListResult> {
    if (!isStockCountListRequest(input)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const tenantId = await inventoryReadTenant(context)

    await scopedCountActor(
      context,
      tenantId,
      input.legalEntityId,
      input.branchId,
      INVENTORY_PERMISSIONS.COUNTS_VIEW
    )

    const db = await connectDatabase()
    return db.$transaction(async (tx) => {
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

      const where = {
        tenantId,
        legalEntityId: input.legalEntityId,
        branchId: input.branchId,
        warehouseId: input.warehouseId,

        ...(input.status ? { status: input.status } : {}),

        ...(input.type ? { type: input.type } : {})
      }

      const { total, rows } = await readInventoryPage(
        input,
        (skip, take) => tx.stockCount.findMany({
          where,
          select: countSelect,

          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],

          skip, take
        }),
        () => tx.stockCount.count({ where })
      )

      return {
        items: rows.map(countToRecord),
        page: input.page,
        pageSize: input.pageSize,
        total,
        totalPages: Math.ceil(total / input.pageSize)
      }
    })
  },

  async get(context: RpcContext, input: StockCountIdRequest): Promise<StockCountRecord | null> {
    if (!isStockCountIdRequest(input)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    try {
      const count = await readCountForScope(
        context,
        input.stockCountId,
        INVENTORY_PERMISSIONS.COUNTS_VIEW
      )

      return count === null ? null : countToRecord(count)
    } catch (error: unknown) {
      if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') {
        return null
      }

      throw error
    }
  },

  async lines(
    context: RpcContext,
    input: StockCountLineListRequest
  ): Promise<StockCountLineListResult> {
    if (!isStockCountLineListRequest(input)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const count = await readCountForScope(
      context,
      input.stockCountId,
      INVENTORY_PERMISSIONS.COUNTS_VIEW
    )

    if (!count) {
      throw new RpcFault('INVALID_REQUEST')
    }

    let viewOpeningCost = false
    if (count.type === 'OPENING') {
      try {
        const financialActor = await authorizeAccounting(context, ACCOUNTING_PERMISSIONS.JOURNALS_VIEW, count.legalEntityId)
        const inventoryActor = await scopedCountActor(context, count.tenantId, count.legalEntityId, count.branchId, INVENTORY_PERMISSIONS.COUNTS_VIEW)
        viewOpeningCost = financialActor.tenantId === inventoryActor.tenantId && financialActor.userId === inventoryActor.userId &&
          financialActor.sessionId === inventoryActor.sessionId && financialActor.membershipId === inventoryActor.membershipId &&
          financialActor.deviceId === inventoryActor.deviceId
      } catch (error) {
        if (!(error instanceof RpcFault && error.code === 'ACCESS_DENIED')) throw error
      }
    }
    const db = await connectDatabase()
    return db.$transaction(async (tx) => {
      const where = {
        tenantId: count.tenantId,
        stockCountId: count.id,
        legalEntityId: count.legalEntityId,
        branchId: count.branchId,
        warehouseId: count.warehouseId
      }

      const current = await tx.stockCount.findFirst({
        where: { tenantId: count.tenantId, id: count.id,
          legalEntityId: count.legalEntityId, branchId: count.branchId, warehouseId: count.warehouseId },
        select: { isBlindCount: true, status: true }
      })
      if (!current) throw new RpcFault('INVALID_REQUEST')
      const blind = current.isBlindCount && !['SUBMITTED', 'APPROVED', 'POSTED'].includes(current.status)

      const { total, rows } = await readInventoryPage(
        input,
        (skip, take) => tx.stockCountLine.findMany({
          where,
          select: countLineSelect,

          orderBy: [{ lineNumber: 'asc' }, { id: 'asc' }],

          skip, take
        }),
        () => tx.stockCountLine.count({ where })
      )

      return {
        items: rows.map((row) => countLineToRecord(row, blind, viewOpeningCost)),

        page: input.page,
        pageSize: input.pageSize,
        total,

        totalPages: Math.ceil(total / input.pageSize)
      }
    })
  },

  async create(context: RpcContext, input: InventoryCountCreateRequest): Promise<StockCountRecord> {
    if (!isInventoryCountCreateRequest(input)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const tenantId = await inventoryReadTenant(context)

    const actor = await scopedCountActor(
      context,
      tenantId,
      input.legalEntityId,
      input.branchId,
      INVENTORY_PERMISSIONS.COUNTS_MANAGE
    )

    const db = await connectDatabase()

    try {
      return await db.$transaction(
        async (tx) => {
          if (input.countCode !== AUTO_COUNT_CODE) {
            return createInventoryCount(tx, actor, input)
          }

          if (input.type === 'OPENING') {
            throw new RpcFault('INVALID_REQUEST')
          }

          const existing = await tx.stockCount.findMany({
            where: {
              tenantId: actor.tenantId,
              legalEntityId: input.legalEntityId,
              branchId: input.branchId,

              countCode: {
                startsWith: 'CNT-'
              }
            },

            select: {
              countCode: true
            }
          })

          const countCode = nextCountCode(existing.map((row) => row.countCode))

          if (!countCode) {
            throw new RpcFault('CONFLICT')
          }

          return createInventoryCount(tx, actor, {
            ...input,
            countCode
          })
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        ['P2002', 'P2034'].includes(error.code)
      ) {
        throw new RpcFault('CONFLICT')
      }

      throw error
    }
  },

  start(context: RpcContext, input: InventoryCountVersionRequest) {
    if (!isInventoryCountVersionRequest(input)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    return mutateCount(context, input, 'START')
  },

  measure(context: RpcContext, input: InventoryCountMeasureRequest) {
    if (!isInventoryCountMeasureRequest(input)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    return mutateCount(context, input, 'MEASURE', input)
  },

  review(context: RpcContext, input: InventoryCountReviewRequest) {
    if (!isInventoryCountReviewRequest(input)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    return mutateCount(context, input, 'REVIEW', input)
  },

  submit(context: RpcContext, input: InventoryCountVersionRequest) {
    if (!isInventoryCountVersionRequest(input)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    return mutateCount(context, input, 'SUBMIT')
  },

  approve(context: RpcContext, input: InventoryCountVersionRequest) {
    if (!isInventoryCountVersionRequest(input)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    return mutateCount(context, input, 'APPROVE')
  },

  post(context: RpcContext, input: InventoryCountVersionRequest) {
    if (!isInventoryCountVersionRequest(input)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    return mutateCount(context, input, 'POST')
  }
}
