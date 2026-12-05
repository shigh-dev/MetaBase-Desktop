// src/main/modules/inventory/inventory.counts.workflow.ts
import { createHash } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'

import {
  countSelectionDraft,
  readCountSelection
} from '../../../shared/contracts/inventory-count-workflow'

import type { InventoryCountCreateRequest } from '../../../shared/contracts/inventory-count-workflow'

import type { AuthorizedInventoryActor } from './inventory.permission-definitions'

import { countSelect, countLineSelect, countToRecord } from './inventory.counts.data'

import { appendInventoryDocumentAudit } from './inventory.documents.audit'

import {
  loadFrozenInventoryCountSnapshot,
  assertInventoryCountSnapshotFresh
} from './inventory.counts.snapshot'

import { applyApprovedInventoryDocument } from './inventory.document-approval'

import { prepareCountVarianceAdjustment } from './inventory.adjustments.from-count'

import { postApprovedCountVarianceMovements } from './inventory.adjustments.posting'

interface CountHeader {
  readonly id: string
  readonly tenantId: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly warehouseId: string
  readonly storageLocationId: string | null
  readonly status: string
  readonly version: number
  readonly countCode: string
  readonly type: string
  readonly isBlindCount: boolean
  readonly freezeExpectedBalance: boolean
  readonly requiresApproval: boolean
  readonly expectedLineCount: number
  readonly countedLineCount: number
  readonly varianceLineCount: number
  readonly approvalReference: string | null
  readonly sourceMovementWatermark: string | null
  readonly sourceLedgerHash: string | null
}

async function readAfter(
  tx: Prisma.TransactionClient,
  actor: AuthorizedInventoryActor,
  countId: string
) {
  const row = await tx.stockCount.findFirst({
    where: {
      tenantId: actor.tenantId,
      id: countId
    },
    select: countSelect
  })

  if (!row) throw new RpcFault('CONFLICT')

  return countToRecord(row)
}

export async function createInventoryCount(
  tx: Prisma.TransactionClient,
  actor: AuthorizedInventoryActor,
  command: InventoryCountCreateRequest
) {
  if (command.type === 'OPENING') {
    throw new RpcFault('INVALID_REQUEST')
  }

  const scope = {
    tenantId: actor.tenantId,
    legalEntityId: command.legalEntityId,
    branchId: command.branchId,
    warehouseId: command.warehouseId
  }

  const [tenant, legalEntity, branch, warehouse, location] = await Promise.all([
    tx.tenant.findFirst({
      where: {
        id: actor.tenantId,
        status: 'ACTIVE',
        archivedAt: null
      },
      select: { id: true }
    }),

    tx.legalEntity.findFirst({
      where: {
        tenantId: actor.tenantId,
        id: command.legalEntityId,
        status: 'ACTIVE',
        archivedAt: null
      },
      select: { id: true }
    }),

    tx.branch.findFirst({
      where: {
        tenantId: actor.tenantId,
        legalEntityId: command.legalEntityId,
        id: command.branchId,
        status: 'ACTIVE',
        archivedAt: null
      },
      select: { id: true }
    }),

    tx.warehouse.findFirst({
      where: {
        tenantId: actor.tenantId,
        legalEntityId: command.legalEntityId,
        branchId: command.branchId,
        id: command.warehouseId,
        archivedAt: null
      },
      select: {
        id: true,
        status: true
      }
    }),

    command.storageLocationId
      ? tx.storageLocation.findFirst({
          where: {
            ...scope,
            id: command.storageLocationId
          },
          select: {
            id: true,
            status: true
          }
        })
      : Promise.resolve(null)
  ])

  if (
    !tenant ||
    !legalEntity ||
    !branch ||
    !warehouse ||
    warehouse.status !== 'ACTIVE' ||
    (command.storageLocationId && (!location || location.status !== 'ACTIVE'))
  ) {
    throw new RpcFault('INVALID_REQUEST')
  }

  const selection = command.productIds ? countSelectionDraft(command.productIds) : null

  if (command.productIds) {
    const products = await tx.product.count({
      where: {
        tenantId: actor.tenantId,

        id: {
          in: [...command.productIds]
        },

        status: 'ACTIVE',
        archivedAt: null,
        kind: 'STOCK_ITEM',
        trackInventory: true,
        trackSerialNumbers: false,

        stockBalances: {
          some: {
            ...scope,

            ...(command.storageLocationId
              ? {
                  storageLocationId: command.storageLocationId
                }
              : {}),

            status: 'CURRENT'
          }
        }
      }
    })

    if (products !== command.productIds.length) {
      throw new RpcFault('INVALID_REQUEST')
    }
  }

  const created = await tx.stockCount.create({
    data: {
      ...scope,

      storageLocationId: command.storageLocationId ?? null,

      countCode: command.countCode,
      type: command.type,
      status: 'DRAFT',

      isBlindCount: command.isBlindCount,
      freezeExpectedBalance: true,
      includeZeroStockProducts: false,
      allowRecount: true,
      requiresApproval: true,

      sourceMovementWatermark: selection,

      createdById: actor.userId,
      originDeviceId: actor.deviceId
    },
    select: countSelect
  })

  await appendInventoryDocumentAudit(tx, actor, {
    legalEntityId: command.legalEntityId,
    branchId: command.branchId,

    actionCode: 'COUNT_CREATE',
    resourceType: 'STOCK_COUNT',

    before: null,
    after: created,

    fields: ['status', 'countCode', 'type', 'sourceMovementWatermark']
  })

  return countToRecord(created)
}

export async function startInventoryCount(
  tx: Prisma.TransactionClient,
  actor: AuthorizedInventoryActor,
  count: CountHeader
) {
  if (
    count.status !== 'DRAFT' ||
    count.type === 'OPENING' ||
    !count.freezeExpectedBalance ||
    !count.requiresApproval ||
    count.tenantId !== actor.tenantId
  ) {
    throw new RpcFault('CONFLICT')
  }

  const [warehouse, location] = await Promise.all([
    tx.warehouse.findFirst({
      where: {
        tenantId: count.tenantId,
        legalEntityId: count.legalEntityId,
        branchId: count.branchId,
        id: count.warehouseId,
        status: 'ACTIVE'
      },
      select: {
        id: true,
        requireLocationTracking: true,
        requireBinTracking: true
      }
    }),

    count.storageLocationId
      ? tx.storageLocation.findFirst({
          where: {
            tenantId: count.tenantId,
            legalEntityId: count.legalEntityId,
            branchId: count.branchId,
            warehouseId: count.warehouseId,
            id: count.storageLocationId,
            status: 'ACTIVE'
          },
          select: { id: true }
        })
      : Promise.resolve(null)
  ])

  if (!warehouse || (count.storageLocationId && !location)) {
    throw new RpcFault('INVALID_REQUEST')
  }

  const marker = count.sourceMovementWatermark

  const selected = marker?.startsWith('selected:v1:') ? readCountSelection(marker) : null

  if (count.sourceLedgerHash !== null || (marker !== null && !selected)) {
    throw new RpcFault('CONFLICT')
  }

  const snapshot = await loadFrozenInventoryCountSnapshot(tx, count, selected ?? undefined)

  if (
    await tx.stockCountLine.findFirst({
      where: { tenantId: actor.tenantId, stockCountId: count.id },
      select: { id: true }
    })
  ) {
    throw new RpcFault('CONFLICT')
  }

  const products = await tx.product.findMany({
    where: { tenantId: actor.tenantId, id: { in: [...new Set(snapshot.rows.map(row => row.productId))] } },
    select: { id: true, kind: true, status: true, trackInventory: true, trackSerialNumbers: true, baseUnitId: true }
  })
  const productsById = new Map(products.map(product => [product.id, product]))
  const lines: Prisma.StockCountLineCreateManyInput[] = []
  let lineNumber = 0

  for (const balance of snapshot.rows) {
    if (
      (warehouse.requireLocationTracking && !balance.storageLocationId) ||
      (warehouse.requireBinTracking && !balance.storageBinId) ||
      (balance.storageBinId && !balance.storageLocationId)
    ) {
      throw new RpcFault('INVALID_REQUEST')
    }

    const product = productsById.get(balance.productId)

    if (
      !product ||
      product.kind !== 'STOCK_ITEM' ||
      product.status !== 'ACTIVE' ||
      !product.trackInventory ||
      product.trackSerialNumbers ||
      product.baseUnitId !== balance.unitId
    ) {
      throw new RpcFault('INVALID_REQUEST')
    }

    const lineKey = `BAL-${createHash('sha256').update(balance.balanceKey).digest('hex')}`

    lineNumber += 1

    lines.push({
        tenantId: count.tenantId,
        legalEntityId: count.legalEntityId,
        branchId: count.branchId,
        warehouseId: count.warehouseId,

        stockCountId: count.id,

        storageLocationId: balance.storageLocationId,

        storageBinId: balance.storageBinId,

        productId: balance.productId,
        productVariantId: balance.productVariantId,
        unitId: balance.unitId,

        lotId: balance.lotId,
        serialNumberId: null,

        lineKey,
        lineNumber,
        status: 'PENDING',

        quantityScale: balance.quantityScale,
        baseQuantityScale: balance.quantityScale,

        expectedQuantityScaled: balance.onHandQuantityScaled,

        expectedBaseQuantityScaled: balance.onHandQuantityScaled,

        countAttemptNumber: 0,
        createdById: actor.userId,
        originDeviceId: actor.deviceId
    })
  }

  for (let offset = 0; offset < lines.length; offset += 25) {
    const batch = lines.slice(offset, offset + 25)
    const created = await tx.stockCountLine.createMany({ data: batch })
    if (created.count !== batch.length) throw new RpcFault('CONFLICT')
  }

  const now = new Date()

  const result = await tx.stockCount.updateMany({
    where: {
      tenantId: actor.tenantId,
      id: count.id,
      version: count.version,
      status: 'DRAFT'
    },

    data: {
      status: 'IN_PROGRESS',
      snapshotAt: now,
      startedAt: now,
      startedById: actor.userId,

      sourceMovementWatermark: snapshot.watermark,

      sourceLedgerHash: snapshot.hash,

      expectedLineCount: snapshot.rows.length,

      version: {
        increment: 1
      },

      updatedById: actor.userId
    }
  })

  if (result.count !== 1) {
    throw new RpcFault('CONFLICT')
  }

  await appendInventoryDocumentAudit(tx, actor, {
    legalEntityId: count.legalEntityId,
    branchId: count.branchId,

    actionCode: 'COUNT_START',
    resourceType: 'STOCK_COUNT',

    before: count,

    after: {
      id: count.id,
      version: count.version + 1,
      status: 'IN_PROGRESS'
    },

    fields: [
      'status',
      'snapshotAt',
      'sourceMovementWatermark',
      'sourceLedgerHash',
      'expectedLineCount'
    ]
  })

  return readAfter(tx, actor, count.id)
}

export async function submitInventoryCount(
  tx: Prisma.TransactionClient,
  actor: AuthorizedInventoryActor,
  count: CountHeader
) {
  if (count.status !== 'IN_PROGRESS' || count.tenantId !== actor.tenantId) {
    throw new RpcFault('CONFLICT')
  }

  await assertInventoryCountSnapshotFresh(tx, count)

  const lines = await tx.stockCountLine.findMany({
    where: {
      tenantId: actor.tenantId,
      stockCountId: count.id
    },
    select: {
      id: true,
      status: true,
      countedQuantityScaled: true,
      varianceQuantityScaled: true,
      requiresReview: true
    },
    take: 201
  })

  if (
    lines.length !== count.expectedLineCount ||
    count.countedLineCount !== lines.length ||
    lines.some(
      (line) =>
        line.countedQuantityScaled === null ||
        line.varianceQuantityScaled === null ||
        line.requiresReview ||
        !['COUNTED', 'ACCEPTED'].includes(line.status) ||
        (line.varianceQuantityScaled !== 0n && line.status !== 'ACCEPTED')
    ) ||
    lines.filter((line) => line.varianceQuantityScaled !== 0n).length !== count.varianceLineCount
  ) {
    throw new RpcFault('CONFLICT')
  }

  const now = new Date()

  const updated = await tx.stockCount.updateMany({
    where: {
      tenantId: actor.tenantId,
      id: count.id,
      status: 'IN_PROGRESS',
      version: count.version
    },
    data: {
      status: 'SUBMITTED',
      submittedById: actor.userId,
      submittedAt: now,
      version: { increment: 1 },
      updatedById: actor.userId
    }
  })

  if (updated.count !== 1) {
    throw new RpcFault('CONFLICT')
  }

  await appendInventoryDocumentAudit(tx, actor, {
    legalEntityId: count.legalEntityId,
    branchId: count.branchId,
    actionCode: 'COUNT_SUBMIT',
    resourceType: 'STOCK_COUNT',
    before: count,
    after: {
      id: count.id,
      status: 'SUBMITTED',
      version: count.version + 1
    },
    fields: ['status', 'submittedAt', 'submittedById']
  })

  return readAfter(tx, actor, count.id)
}

export async function approveInventoryCount(
  tx: Prisma.TransactionClient,
  actor: AuthorizedInventoryActor,
  count: CountHeader
) {
  if (
    count.status !== 'SUBMITTED' ||
    count.tenantId !== actor.tenantId ||
    !count.requiresApproval
  ) {
    throw new RpcFault('CONFLICT')
  }

  await assertInventoryCountSnapshotFresh(tx, count)

  const approvalReference = await applyApprovedInventoryDocument(tx, actor, {
    legalEntityId: count.legalEntityId,
    branchId: count.branchId,
    resourceType: 'STOCK_COUNT',
    resourceId: count.id,
    version: count.version,
    actionCode: 'inventory.stock-count.approve'
  })

  const now = new Date()

  const updated = await tx.stockCount.updateMany({
    where: {
      tenantId: actor.tenantId,
      id: count.id,
      version: count.version,
      status: 'SUBMITTED'
    },
    data: {
      status: 'APPROVED',
      approvalReference,
      approvedById: actor.userId,
      approvedAt: now,
      version: { increment: 1 },
      updatedById: actor.userId
    }
  })

  if (updated.count !== 1) {
    throw new RpcFault('CONFLICT')
  }

  await appendInventoryDocumentAudit(tx, actor, {
    legalEntityId: count.legalEntityId,
    branchId: count.branchId,
    actionCode: 'COUNT_APPROVE',
    resourceType: 'STOCK_COUNT',
    before: count,
    after: {
      id: count.id,
      status: 'APPROVED',
      version: count.version + 1
    },
    fields: ['status', 'approvalReference', 'approvedAt']
  })

  await prepareCountVarianceAdjustment(tx, actor, {
    ...count,
    status: 'APPROVED',
    version: count.version + 1,
    approvalReference
  })

  return readAfter(tx, actor, count.id)
}

export async function postInventoryCount(
  tx: Prisma.TransactionClient,
  actor: AuthorizedInventoryActor,
  count: CountHeader
) {
  if (
    count.status !== 'APPROVED' ||
    count.tenantId !== actor.tenantId ||
    !count.approvalReference ||
    !count.requiresApproval
  ) {
    throw new RpcFault('CONFLICT')
  }

  await assertInventoryCountSnapshotFresh(tx, count)

  const adjustments = await tx.stockAdjustment.findMany({
    where: {
      tenantId: actor.tenantId,
      stockCountId: count.id,
      legalEntityId: count.legalEntityId,
      branchId: count.branchId,
      warehouseId: count.warehouseId
    },
    take: 2
  })

  if (
    adjustments.length > 1 ||
    (count.varianceLineCount === 0 && adjustments.length !== 0) ||
    (count.varianceLineCount !== 0 && adjustments.length !== 1)
  ) {
    throw new RpcFault('CONFLICT')
  }

  const adjustment = adjustments[0] ?? null

  let posted = 0
  let approvalReference: string | null = null

  if (adjustment) {
    if (
      adjustment.reason !== 'COUNT_VARIANCE' ||
      adjustment.status !== 'PENDING_APPROVAL' ||
      !adjustment.requiresApproval ||
      adjustment.expectedMovementCount !== count.varianceLineCount
    ) {
      throw new RpcFault('CONFLICT')
    }

    approvalReference = await applyApprovedInventoryDocument(tx, actor, {
      legalEntityId: count.legalEntityId,
      branchId: count.branchId,
      resourceType: 'STOCK_ADJUSTMENT',
      resourceId: adjustment.id,
      version: adjustment.version,
      actionCode: 'inventory.stock-adjustment.approve'
    })

    posted = await postApprovedCountVarianceMovements(tx, actor, count, adjustment)
  } else if (
    await tx.stockMovement.findFirst({
      where: { tenantId: actor.tenantId, stockCountId: count.id },
      select: { id: true }
    })
  ) {
    throw new RpcFault('CONFLICT')
  }

  const now = new Date()

  if (adjustment) {
    const updated = await tx.stockAdjustment.updateMany({
      where: {
        tenantId: actor.tenantId,
        id: adjustment.id,
        status: 'PENDING_APPROVAL',
        version: adjustment.version
      },

      data: {
        status: 'POSTED',
        approvalReference,
        approvedById: actor.userId,
        approvedAt: now,
        postedById: actor.userId,
        postedAt: now,
        postedMovementCount: posted,
        version: { increment: 1 },
        updatedById: actor.userId
      }
    })

    if (updated.count !== 1) {
      throw new RpcFault('CONFLICT')
    }

    await appendInventoryDocumentAudit(tx, actor, {
      legalEntityId: count.legalEntityId,
      branchId: count.branchId,
      actionCode: 'ADJUSTMENT_POST',
      resourceType: 'STOCK_ADJUSTMENT',
      before: adjustment,
      after: {
        id: adjustment.id,
        status: 'POSTED',
        version: adjustment.version + 1
      },
      fields: ['status', 'approvalReference', 'postedMovementCount', 'postedAt']
    })
  }

  const lines = await tx.stockCountLine.findMany({
    where: {
      tenantId: actor.tenantId,
      stockCountId: count.id
    },
    select: countLineSelect,
    take: 201
  })

  if (lines.length !== count.expectedLineCount) {
    throw new RpcFault('CONFLICT')
  }

  for (const line of lines) {
    if (!['COUNTED', 'ACCEPTED'].includes(line.status)) {
      throw new RpcFault('CONFLICT')
    }

    const changed = await tx.stockCountLine.updateMany({
      where: {
        tenantId: actor.tenantId,
        id: line.id,
        version: line.version,
        stockCountId: count.id,
        status: line.status
      },
      data: {
        status: 'POSTED',
        postedAt: now,
        version: { increment: 1 },
        updatedById: actor.userId
      }
    })

    if (changed.count !== 1) {
      throw new RpcFault('CONFLICT')
    }

    await appendInventoryDocumentAudit(tx, actor, {
      legalEntityId: count.legalEntityId,
      branchId: count.branchId,
      actionCode: 'COUNT_LINE_POST',
      resourceType: 'STOCK_COUNT_LINE',
      before: line,
      after: {
        id: line.id,
        status: 'POSTED',
        version: line.version + 1
      },
      fields: ['status', 'postedAt']
    })
  }

  const result = await tx.stockCount.updateMany({
    where: {
      tenantId: actor.tenantId,
      id: count.id,
      status: 'APPROVED',
      version: count.version
    },
    data: {
      status: 'POSTED',
      postedAt: now,
      completedAt: now,
      postedById: actor.userId,
      version: { increment: 1 },
      updatedById: actor.userId
    }
  })

  if (result.count !== 1) {
    throw new RpcFault('CONFLICT')
  }

  await appendInventoryDocumentAudit(tx, actor, {
    legalEntityId: count.legalEntityId,
    branchId: count.branchId,
    actionCode: 'COUNT_POST',
    resourceType: 'STOCK_COUNT',
    before: count,
    after: {
      id: count.id,
      status: 'POSTED',
      version: count.version + 1
    },
    fields: ['status', 'postedAt', 'completedAt']
  })

  return readAfter(tx, actor, count.id)
}
