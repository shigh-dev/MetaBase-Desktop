// src/main/modules/inventory/inventory.adjustments.posting.ts
import { decodeOpeningFx, openingCost, postOpeningJournal } from './inventory.opening.valuation'
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'

import {
  isStockMovementDraft
} from '../../../shared/contracts/stock-movements'

import type {
  StockMovementDraft
} from '../../../shared/contracts/stock-movements'

import type {
  AuthorizedInventoryActor
} from './inventory.permission-definitions'

import {
  assertCountVariancePostingEligibility
} from './inventory.adjustments.eligibility'

import {
  applyInventoryMovementProjection
} from './inventory.balances.projection'

export async function postApprovedCountVarianceMovements(
  tx: Prisma.TransactionClient,
  actor: AuthorizedInventoryActor,

  count: {
    id: string
    tenantId: string
    legalEntityId: string
    branchId: string
    warehouseId: string
    status: string
    version: number
    type: string
  },

  adjustment: {
    id: string
    tenantId: string
    legalEntityId: string
    branchId: string
    warehouseId: string
    stockCountId: string | null
    status: string
    expectedMovementCount: number
    postedMovementCount: number
  }
): Promise<number> {
  if (
    count.status !== 'APPROVED' ||
    adjustment.status !== 'PENDING_APPROVAL' ||
    count.tenantId !== actor.tenantId ||
    adjustment.tenantId !== actor.tenantId ||
    adjustment.stockCountId !== count.id ||
    adjustment.branchId !== count.branchId ||
    adjustment.legalEntityId !== count.legalEntityId ||
    adjustment.warehouseId !== count.warehouseId ||
    adjustment.postedMovementCount !== 0
  ) {
    throw new RpcFault('CONFLICT')
  }

  const priorMovement = await tx.stockMovement.count({
    where: {
      tenantId: count.tenantId,
      stockCountId: count.id
    }
  })

  if (priorMovement !== 0) {
    throw new RpcFault('CONFLICT')
  }

  const lines = await tx.stockCountLine.findMany({
    where: {
      tenantId: count.tenantId,
      legalEntityId: count.legalEntityId,
      branchId: count.branchId,
      warehouseId: count.warehouseId,
      stockCountId: count.id
    },

    orderBy: [
      { lineNumber: 'asc' },
      { id: 'asc' }
    ],

    take: 501
  })

  if (lines.length > 500) {
    throw new RpcFault('CONFLICT')
  }

  let posted = 0
  const now = new Date().toISOString()

  for (const line of lines) {
    if (
      !['COUNTED', 'ACCEPTED'].includes(line.status) ||
      line.varianceQuantityScaled === null ||
      line.varianceBaseQuantityScaled === null ||
      line.countedQuantityScaled === null ||
      line.expectedQuantityScaled === null ||
      line.countedQuantityScaled -
        line.expectedQuantityScaled !==
          line.varianceQuantityScaled ||
      line.countedBaseQuantityScaled === null ||
      line.expectedBaseQuantityScaled === null ||
      line.countedBaseQuantityScaled -
        line.expectedBaseQuantityScaled !==
          line.varianceBaseQuantityScaled ||
      line.varianceBaseQuantityScaled !==
        line.varianceQuantityScaled ||
      line.quantityScale !== line.baseQuantityScale
    ) {
      throw new RpcFault('CONFLICT')
    }

    if (
      count.type === 'OPENING' &&
      (
        line.varianceQuantityScaled <= 0n ||
        line.expectedQuantityScaled !== 0n ||
        line.expectedBaseQuantityScaled !== 0n
      )
    ) {
      throw new RpcFault('CONFLICT')
    }

    if (line.varianceQuantityScaled === 0n) {
      continue
    }

    await assertCountVariancePostingEligibility(
      tx,
      line,
      line.varianceQuantityScaled
    )

    const draft: StockMovementDraft = {
      tenantId: count.tenantId,
      legalEntityId: count.legalEntityId,
      branchId: count.branchId,
      warehouseId: count.warehouseId,

      storageLocationId: line.storageLocationId,
      storageBinId: line.storageBinId,

      productId: line.productId,
      productVariantId: line.productVariantId,
      unitId: line.unitId,

      lotId: line.lotId,
      serialNumberId: null,

      movementType:
        count.type === 'OPENING'
          ? 'OPENING'
          : line.varianceQuantityScaled > 0n
            ? 'COUNT_GAIN'
            : 'COUNT_LOSS',

      sourceType: 'STOCK_COUNT',
      sourceDocumentId: count.id,
      sourceEventId:
        `count:${count.id}:approved:${count.version}`,

      sourceLineKey: line.lineKey,
      movementIndex: 0,
      sourceAggregateVersion: count.version,

      quantityDeltaScaled:
        line.varianceQuantityScaled.toString(),

      quantityScale: line.quantityScale,

      baseQuantityDeltaScaled:
        line.varianceBaseQuantityScaled.toString(),

      baseQuantityScale: line.baseQuantityScale,

      conversionNumerator: '1',
      conversionDenominator: '1',

      occurredAt: now,
      effectiveAt: now,

      reasonCode:
        count.type === 'OPENING'
          ? 'OPENING_BALANCE'
          : 'COUNT_VARIANCE'
    }

    if (!isStockMovementDraft(draft)) {
      throw new RpcFault('CONFLICT')
    }

    let cost = {}
    if (count.type === 'OPENING') {
      if (line.openingUnitCostMinor === null || line.openingCostCurrencyCode === null) throw new RpcFault('CONFLICT')
      cost = (await openingCost(tx, count, line.openingUnitCostMinor, line.openingCostCurrencyCode,
        line.varianceQuantityScaled, line.quantityScale, line.openingFxSnapshot === null ? undefined : decodeOpeningFx(line.openingFxSnapshot))).movement
    }
    const movement = await tx.stockMovement.create({
      data: {
        ...cost,
        ...(count.type === 'OPENING' ? { postedAt: new Date(now) } : {}),
        tenantId: draft.tenantId,
        legalEntityId: draft.legalEntityId,
        branchId: draft.branchId,
        warehouseId: draft.warehouseId,

        storageLocationId: line.storageLocationId,
        storageBinId: line.storageBinId,

        productId: line.productId,
        productVariantId: line.productVariantId,
        unitId: line.unitId,

        lotId: line.lotId,
        serialNumberId: null,

        movementType: draft.movementType,
        sourceType: 'STOCK_COUNT',
        sourceDocumentId: count.id,
        sourceLineKey: line.lineKey,
        sourceEventId: draft.sourceEventId,
        sourceAggregateVersion: count.version,

        stockCountId: count.id,
        stockAdjustmentId: adjustment.id,

        quantityDeltaScaled:
          line.varianceQuantityScaled,

        quantityScale: line.quantityScale,

        baseQuantityDeltaScaled:
          line.varianceBaseQuantityScaled,

        baseQuantityScale: line.baseQuantityScale,

        conversionNumerator: 1n,
        conversionDenominator: 1n,

        occurredAt: new Date(now),
        effectiveAt: new Date(now),

        reasonCode:
          count.type === 'OPENING'
            ? 'OPENING_BALANCE'
            : 'COUNT_VARIANCE',

        actorUserId: actor.userId,
        originDeviceId: actor.deviceId,
        originBranchId: count.branchId
      }
    })

    if (count.type === 'OPENING') await postOpeningJournal(tx, actor, movement, false)

    await applyInventoryMovementProjection(
      tx,
      draft,
      movement
    )

    posted += 1
  }

  if (posted !== adjustment.expectedMovementCount) {
    throw new RpcFault('CONFLICT')
  }

  return posted
}