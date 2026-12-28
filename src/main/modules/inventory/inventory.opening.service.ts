import { valueAvailableIssue } from './inventory.adjustment.valuation'
import { appendStockLedgerMovement } from './inventory.stock-ledger.service'
// src/main/modules/inventory/inventory.opening.service.ts
import { findReferenceOpeningPrice } from './inventory.opening.reference-cost'
import { OperationFault } from '../../platform/ipc/operation-fault'
import { authorizeOpeningAccounting, decodeOpeningFx, isReferenceOpeningSnapshot, referenceOpeningCost, historyOpeningCost, nextOpeningTime, openingCost, postOpeningJournal, postOwnerReductionJournal, verifyOpeningMovementCost } from './inventory.opening.valuation'
import { inspectOpeningPurge, purgeVerifiedOpening } from './inventory.opening.reversal.service'
import { isStockResetRequest, type StockResetRequest, isStockReductionRequest, type StockReductionRequest } from '../../../shared/contracts/inventory-opening'
import { createHash } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { ProductActor } from '../products/products.permissions'
import type { ProductOpeningStockRequest, ProductOpeningStockResult } from '../../../shared/contracts/products'
import { authorizeWarehouseOperation, WAREHOUSE_PERMISSIONS } from '../warehouses/warehouses.permission-definitions'
import { authorizeProductOperation, PRODUCT_PERMISSIONS } from '../products/products.permissions'
import { inventoryReadTenant } from './inventory.movements.service'
import {
  authorizeInventoryOperation,
  INVENTORY_PERMISSIONS
} from './inventory.permission-definitions'
import type { AuthorizedInventoryActor } from './inventory.permission-definitions'
import { countSelect, countToRecord } from './inventory.counts.data'
import { appendInventoryDocumentAudit } from './inventory.documents.audit'
import { assertCountVariancePostingEligibility } from './inventory.adjustments.eligibility'
import { assertInventoryInt64, rescaleStockQuantity } from './inventory.balances.projection'
import { readVerifiedWeightedAverageStock } from './inventory.weighted-average-cost.service'
import { readOpeningCurrencies } from '../pricing/pricing.exchange-rate.service'
import { deriveStockBalanceKey } from '../../../shared/contracts/stock-balances'
import { isStockMovementDraft } from '../../../shared/contracts/stock-movements'
import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'
import { listOpeningOptions } from './inventory.opening.options'
import type { OpeningFx } from '../../../shared/contracts/inventory-opening-fx'
import { isInventoryScale } from '../../../shared/contracts/inventory-validation'
import type { InventoryBranchScope, InventoryWarehouseScope } from '../../../shared/contracts/inventory-validation'
import {
  isInventoryOpeningRequest,
  isInventoryOpeningOptionsRequest,
  isInventoryOpeningBatchRequest,
  nextOpeningCode,
  parseOpeningQuantity,
  validOpeningQuantity
} from '../../../shared/contracts/inventory-opening'
import type {
  InventoryOpeningRequest,
  InventoryOpeningBatchRequest,
  InventoryOpeningBatchResult,
  InventoryOpeningOptionsRequest,
  InventoryOpeningOptionsResult,
  InventoryOpeningBatchLine
} from '../../../shared/contracts/inventory-opening'

type Tx = Prisma.TransactionClient

type Scope = InventoryWarehouseScope & {
  readonly tenantId: string
}

const BASE_SOURCE = 'METABASE:BASE_VARIANT_V1'

function invalid(): never {
  throw new RpcFault('INVALID_REQUEST')
}

function conflict(): never {
  throw new RpcFault('CONFLICT')
}

function denied(): never {
  throw new RpcFault('ACCESS_DENIED')
}

async function assertSingleOwner(tx: Tx, actor: AuthorizedInventoryActor): Promise<void> {
  const now = new Date()

  const members = await tx.userMembership.findMany({
    where: {
      tenantId: actor.tenantId,
      status: { notIn: ['REVOKED', 'LEFT'] }
    },
    select: {
      id: true,
      userId: true,
      status: true,
      archivedAt: true,
      expiresAt: true
    },
    take: 2
  })

  const member = members[0]

  if (
    members.length !== 1 ||
    !member ||
    member.id !== actor.membershipId ||
    member.userId !== actor.userId ||
    member.status !== 'ACTIVE' ||
    member.archivedAt !== null ||
    (member.expiresAt !== null && member.expiresAt <= now)
  )
    denied()

  const role = await tx.role.findFirst({
    where: {
      tenantId: actor.tenantId,
      ownerKey: actor.tenantId,
      code: 'OWNER',
      kind: 'TENANT',
      status: 'ACTIVE',
      archivedAt: null,
      isSystemProtected: true,
      isAssignable: false
    },
    select: { id: true }
  })

  if (!role) denied()

  const assignment = await tx.roleAssignment.findFirst({
    where: {
      tenantId: actor.tenantId,
      membershipId: actor.membershipId,
      roleId: role.id,
      scope: 'TENANT',
      targetKey: `TENANT:${actor.tenantId}`,
      status: 'ACTIVE',
      revokedAt: null,
      validFrom: { lte: now },
      OR: [{ validUntil: null }, { validUntil: { gt: now } }]
    },
    select: { id: true }
  })

  if (!assignment) denied()
}

async function resolveDimension(
  tx: Tx,
  scope: Scope,
  productId: string,
  owner?: AuthorizedInventoryActor,
  allowExisting = false
) {
  const product = await tx.product.findFirst({
    where: {
      tenantId: scope.tenantId,
      id: productId,
      status: 'ACTIVE',
      archivedAt: null,
      kind: 'STOCK_ITEM',
      trackInventory: true,
      hasVariants: false,
      trackLots: false,
      trackSerialNumbers: false,
      requiresExpiryDate: false,
      isSystemProtected: false
    },
    select: {
      baseUnitId: true,
      allowFractionalQuantity: true,
      isSellable: true,
      isPurchasable: true,
      isReturnable: true
    }
  })

  if (!product?.baseUnitId) invalid()

  const history = { ...scope, productId }

  const [movement, balances] = await Promise.all([
    tx.stockMovement.findFirst({ where: history, select: { id: true } }),
    tx.stockBalance.findMany({ where: history, take: 2 })
  ])
  const balance = balances[0]
  if (movement || balance) {
    if (!allowExisting || !owner || balances.length !== 1 || balance.status !== 'CURRENT' ||
      balance.failureReasonCode !== null || balance.inventoryValueMinor !== null ||
      balance.valuationCurrencyCode !== null || balance.valuationMethodSnapshot !== null ||
      balance.sourceLedgerHash !== null || balance.reservedQuantityScaled < 0n ||
      balance.availableQuantityScaled < 0n ||
      balance.onHandQuantityScaled !== balance.availableQuantityScaled + balance.reservedQuantityScaled)
      conflict()
    if (!movement && (balance.onHandQuantityScaled !== 0n || balance.sourceMovementCount !== 0n ||
      balance.damagedQuantityScaled !== 0n || balance.quarantinedQuantityScaled !== 0n ||
      balance.lastMovementId || balance.lastMovementEventId || balance.lastMovementPostedAt ||
      balance.sourceEventWatermark)) conflict()
  }
  if (!movement && await tx.stockCountLine.findFirst({
    where: { ...history, stockCount: { type: 'OPENING', status: 'POSTED' } }, select: { id: true }
  })) conflict()

  const variants = await tx.productVariant.findMany({
    where: {
      tenantId: scope.tenantId,
      productId
    },
    select: {
      id: true,
      status: true,
      archivedAt: true,
      sourceKey: true,
      variantKey: true,
      isDefault: true
    },
    take: 2
  })

  let productVariantId: string

  if (variants.length === 0 && owner && !movement) {
    const created = await tx.productVariant.create({
      data: {
        tenantId: scope.tenantId,
        productId,
        variantKey: 'BASE',
        sourceKey: BASE_SOURCE,
        status: 'ACTIVE',
        isDefault: true,
        isSellable: product.isSellable,
        isPurchasable: product.isPurchasable,
        isReturnable: product.isReturnable,
        activatedAt: new Date(),
        createdById: owner.userId,
        updatedById: owner.userId,
        originDeviceId: owner.deviceId
      },
      select: { id: true }
    })

    productVariantId = created.id
  } else {
    const variant = variants[0]

    if (
      variants.length !== 1 ||
      !variant ||
      variant.status !== 'ACTIVE' ||
      variant.archivedAt !== null ||
      (variant.sourceKey === BASE_SOURCE && (variant.variantKey !== 'BASE' || !variant.isDefault))
    )
      invalid()

    productVariantId = variant.id
  }

  const unit = await tx.unit.findFirst({
    where: {
      id: product.baseUnitId,
      status: 'ACTIVE',
      archivedAt: null,
      OR: [{ tenantId: null }, { tenantId: scope.tenantId }]
    },
    select: {
      id: true,
      ownerKey: true,
      quantityScale: true,
      allowsFractionalQuantity: true
    }
  })

  if (!unit || !isInventoryScale(unit.quantityScale)) invalid()

  const assignments = await tx.productUnit.findMany({
    where: {
      tenantId: scope.tenantId,
      productId,
      unitId: unit.id,
      unitOwnerKey: unit.ownerKey,
      status: 'ACTIVE',
      archivedAt: null,
      isStockUnit: true,
      OR: [{ productVariantId }, { productVariantId: null }]
    },
    take: 3
  })

  if (assignments.length > 2) invalid()

  const exact = assignments.filter((row) => row.productVariantId === productVariantId)

  const applicable = exact.length
    ? exact
    : assignments.filter((row) => row.productVariantId === null)

  if (applicable.length !== 1) invalid()

  const assignment = applicable[0]

  if (
    !assignment.isBaseUnit ||
    !assignment.isDefaultStockUnit ||
    !isInventoryScale(assignment.quantityScale) ||
    assignment.quantityScale > unit.quantityScale
  )
    invalid()

  const dimension = {
    ...scope,
    productId,
    productVariantId,
    unitId: unit.id,
    storageLocationId: null,
    storageBinId: null,
    lotId: null,
    serialNumberId: null,
    quantityScale: assignment.quantityScale,
    baseQuantityScale: assignment.quantityScale
  }

  if (balance && (balance.balanceKey !== deriveStockBalanceKey(dimension) ||
    balance.productVariantId !== productVariantId || balance.unitId !== unit.id ||
    balance.storageLocationId || balance.storageBinId || balance.lotId)) conflict()
  await assertCountVariancePostingEligibility(tx, dimension, 1n)

  return {
    dimension,
    hasStockHistory: Boolean(movement),
    fractional:
      product.allowFractionalQuantity &&
      unit.allowsFractionalQuantity &&
      assignment.allowFractionalQuantity,
    step: assignment.quantityStepScaled
  }
}

function snapshotHash(d: Awaited<ReturnType<typeof resolveDimension>>['dimension']): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        'opening-v1',
        d.tenantId,
        d.legalEntityId,
        d.branchId,
        d.warehouseId,
        d.productId,
        d.productVariantId,
        d.unitId,
        d.quantityScale
      ])
    )
    .digest('hex')
}

export async function assertOpeningCountFresh(
  tx: Tx,
  count: Scope & {
    readonly id: string
    readonly type: string
    readonly storageLocationId: string | null
    readonly sourceMovementWatermark: string | null
    readonly sourceLedgerHash: string | null
    readonly expectedLineCount: number
  }
): Promise<void> {
  if (count.type !== 'OPENING' || count.storageLocationId !== null || count.expectedLineCount !== 1)
    conflict()

  const scope = {
    tenantId: count.tenantId,
    legalEntityId: count.legalEntityId,
    branchId: count.branchId,
    warehouseId: count.warehouseId
  }

  const rows = await tx.stockCountLine.findMany({
    where: { ...scope, stockCountId: count.id },
    take: 2
  })

  if (rows.length !== 1) conflict()

  const line = rows[0]

  const { dimension, fractional, step } = await resolveDimension(tx, scope, line.productId)

  const hash = snapshotHash(dimension)

  if (
    count.sourceMovementWatermark !== `opening:v1:${hash}` ||
    count.sourceLedgerHash !== hash ||
    line.lineNumber !== 1 ||
    line.lineKey !== `OPEN-${line.productId}` ||
    line.productVariantId !== dimension.productVariantId ||
    line.unitId !== dimension.unitId ||
    line.quantityScale !== dimension.quantityScale ||
    line.baseQuantityScale !== dimension.baseQuantityScale ||
    line.storageLocationId !== null ||
    line.storageBinId !== null ||
    line.lotId !== null ||
    line.serialNumberId !== null ||
    line.status !== 'ACCEPTED' ||
    line.requiresReview ||
    !line.countedById ||
    !line.reviewedById ||
    line.countedById === line.reviewedById ||
    line.expectedQuantityScaled !== 0n ||
    line.expectedBaseQuantityScaled !== 0n ||
    line.countedQuantityScaled === null ||
    line.countedBaseQuantityScaled !== line.countedQuantityScaled ||
    line.varianceQuantityScaled !== line.countedQuantityScaled ||
    line.varianceBaseQuantityScaled !== line.countedQuantityScaled ||
    !validOpeningQuantity(
      line.countedQuantityScaled.toString(),
      line.quantityScale,
      fractional,
      step
    )
  )
    conflict()
}

async function createOpening(
  tx: Tx,
  actor: AuthorizedInventoryActor,
  input: InventoryOpeningRequest,
  expected?: InventoryOpeningBatchLine,
  allocateCode?: () => Promise<string>,
  ownerChecked = false,
  newProduct = false,
  operationId?: string
) {
  const direct = input.ownerConfirmed === true

  if (direct && !ownerChecked) {
    await assertSingleOwner(tx, actor)
  }

  const scope: Scope = {
    tenantId: actor.tenantId,
    legalEntityId: input.legalEntityId,
    branchId: input.branchId,
    warehouseId: input.warehouseId
  }

  const batch = direct && operationId !== undefined
  const key = batch
    ? `opening-add:${operationId}:${input.productId}`
    : `opening:${scope.warehouseId}:${input.productId}`
  const description = input.description?.trim() ?? null

  const previous = await tx.stockCount.findFirst({
    where: {
      ...scope,
      idempotencyKey: key
    },
    select: {
      ...countSelect,
      description: true,
      createdById: true
    }
  })

  if (previous) {
    const lines = await tx.stockCountLine.findMany({
      where: { ...scope, stockCountId: previous.id },
      take: 2
    })

    if (
      previous.type !== 'OPENING' ||
      previous.createdById !== actor.userId ||
      previous.description !== description ||
      previous.status === 'CANCELLED' ||
      previous.requiresApproval === direct ||
      lines.length !== 1 ||
      lines[0].productId !== input.productId ||
      (expected &&
        (lines[0].unitId !== expected.unitId ||
          lines[0].quantityScale !== expected.quantityScale)) ||
      (input.referencePrice === true ? !isReferenceOpeningSnapshot(lines[0].openingFxSnapshot) :
        isReferenceOpeningSnapshot(lines[0].openingFxSnapshot) ||
        lines[0].openingUnitCostMinor !== BigInt(input.unitCostMinor) ||
        lines[0].openingCostCurrencyCode !== input.costCurrencyCode ||
        (lines[0].openingFxSnapshot === null ? input.fx !== undefined : !input.fx ||
          Object.entries(decodeOpeningFx(lines[0].openingFxSnapshot)).some(([key, value]) => input.fx?.[key as keyof OpeningFx] !== value))) ||
      lines[0].countedQuantityScaled === null ||
      lines[0].varianceQuantityScaled === null ||
      parseOpeningQuantity(input.quantity, lines[0].quantityScale) !==
        lines[0].varianceQuantityScaled.toString()
    )
      conflict()

    if (direct) {
      const line = lines[0]

      if (
        previous.status !== 'POSTED' ||
        line.status !== 'POSTED' ||
        !previous.sourceLedgerHash ||
        previous.sourceMovementWatermark !== `opening:owner:v1:${previous.sourceLedgerHash}`
      )
        conflict()

      const movements = await tx.stockMovement.findMany({
        where: { ...scope, stockCountId: previous.id },
        take: 2
      })

      const movement = movements[0]

      if (
        movements.length !== 1 ||
        !movement ||
        movement.movementType !== 'OPENING' ||
        movement.sourceType !== 'OPENING' ||
        movement.sourceDocumentId !== previous.id ||
        movement.productId !== line.productId ||
        movement.productVariantId !== line.productVariantId ||
        movement.unitId !== line.unitId ||
        movement.quantityDeltaScaled !== line.varianceQuantityScaled ||
        movement.quantityScale !== line.quantityScale
      )
        conflict()
      await verifyOpeningMovementCost(tx, movement, movement.costCurrencyCode ?? '', Date.now())
    }

    return countToRecord(previous)
  }

  if (
    await tx.stockCountLine.findFirst({
      where: {
        ...scope,
        productId: input.productId,
        stockCount: { status: { notIn: ['CANCELLED', 'POSTED'] } }
      },
      select: { id: true }
    })
  )
    conflict()

  const { dimension, fractional, step, hasStockHistory } = await resolveDimension(
    tx,
    scope,
    input.productId,
    direct || newProduct ? actor : undefined,
    batch
  )

  if (
    expected &&
    (dimension.unitId !== expected.unitId || dimension.quantityScale !== expected.quantityScale)
  )
    conflict()

  const scaled = parseOpeningQuantity(input.quantity, dimension.quantityScale)

  if (scaled === null || !validOpeningQuantity(scaled, dimension.quantityScale, fractional, step))
    invalid()

  const amount = BigInt(scaled)
  // Verify the existing stock first, once, before any new valuation is chosen.
  // The fallback carries its exact existing value per unit, not a selling price.
  const stock = hasStockHistory ? await readVerifiedWeightedAverageStock(tx, actor, {
    ...dimension, conversionNumerator: '1', conversionDenominator: '1', effectiveAt: new Date().toISOString()
  }) : null
  const before = stock ? rescaleStockQuantity(stock.quantityScaled, stock.quantityScale, dimension.quantityScale) : 0n
  const lastPostedAt = stock?.lastMovementPostedAt.getTime() ?? -1
  if (stock && stock.movementCount >= 100000) conflict()

  const canCarryHistory = stock !== null && before > 0n && stock.valueMinor > 0n
  const reference = input.referencePrice === true
    ? await findReferenceOpeningPrice(tx, scope, { productId: dimension.productId, productVariantId: dimension.productVariantId,
        unitId: dimension.unitId }, amount, dimension.quantityScale, canCarryHistory) : null
  const history = input.referencePrice === true && reference === null && canCarryHistory ? stock : null
  const cost = reference ? await referenceOpeningCost(tx, scope, reference.currencyCode, reference.fx, reference.price, amount, dimension.quantityScale)
    : history ? await historyOpeningCost(tx, scope, history.currencyCode, before, history.valueMinor, amount, dimension.quantityScale)
    : input.referencePrice !== true ? { ...await openingCost(tx, scope, BigInt(input.unitCostMinor), input.costCurrencyCode,
        amount, dimension.quantityScale, input.fx, 'current'), unitCostMinor: BigInt(input.unitCostMinor) }
    : (() => { throw new OperationFault('PRODUCT_OPENING_COST_INVALID', 'OPENING_NO_VERIFIED_COST_BASIS') })()
  const costCurrencyCode = reference?.currencyCode ?? (history ? history.currencyCode : input.costCurrencyCode)
  if (!costCurrencyCode) conflict()
  if (stock) {
    if (stock.currencyCode !== cost.movement.costCurrencyCode) conflict()
    assertInventoryInt64(stock.valueMinor + cost.movement.totalCostMinor)
  }
  const after = assertInventoryInt64(before + amount)

  const code = allocateCode ? await allocateCode() : await openingCodeAllocator(tx, scope)()

  const hash = snapshotHash(dimension)
  const now = await nextOpeningTime(lastPostedAt)

  const count = await tx.stockCount.create({
    data: {
      ...scope,
      countCode: code,
      type: 'OPENING',
      status: direct ? 'POSTED' : 'IN_PROGRESS',
      description,
      idempotencyKey: key,
      isBlindCount: false,
      freezeExpectedBalance: true,
      includeZeroStockProducts: true,
      allowRecount: !direct,
      requiresApproval: !direct,
      snapshotAt: now,
      startedAt: now,
      startedById: actor.userId,
      sourceMovementWatermark: direct ? `opening:owner:v1:${hash}` : `opening:v1:${hash}`,
      sourceLedgerHash: hash,
      expectedLineCount: 1,
      countedLineCount: 1,
      varianceLineCount: 1,
      ...(direct
        ? {
            postedAt: now,
            completedAt: now,
            postedById: actor.userId
          }
        : {}),
      createdById: actor.userId,
      originDeviceId: actor.deviceId
    },
    select: countSelect
  })

  const line = await tx.stockCountLine.create({
    data: {
      ...dimension,
      stockCountId: count.id,
      lineKey: `OPEN-${input.productId}`,
      lineNumber: 1,
      status: direct ? 'POSTED' : 'REVIEW_REQUIRED',
      expectedQuantityScaled: before,
      expectedBaseQuantityScaled: before,
      countedQuantityScaled: after,
      countedBaseQuantityScaled: after,
      varianceQuantityScaled: amount,
      varianceBaseQuantityScaled: amount,
      openingUnitCostMinor: cost.unitCostMinor,
      openingCostCurrencyCode: costCurrencyCode,
      openingFxSnapshot: cost.snapshot,
      countAttemptNumber: 1,
      isUnexpectedItem: !hasStockHistory,
      requiresReview: !direct,
      reasonCode: 'OPENING_BALANCE',
      varianceReasonCode: 'OPENING_BALANCE',
      countedById: actor.userId,
      firstCountedAt: now,
      lastCountedAt: now,
      ...(direct ? { postedAt: now } : {}),
      createdById: actor.userId,
      originDeviceId: actor.deviceId
    },
    select: {
      id: true,
      status: true,
      version: true,
      lineKey: true
    }
  })

  if (direct) {
    const draft: StockMovementDraft = {
      ...dimension,
      movementType: 'OPENING',
      sourceType: 'OPENING',
      sourceEventId: `opening:${count.id}:owner`,
      sourceDocumentId: count.id,
      sourceLineKey: line.lineKey,
      movementIndex: 0,
      sourceAggregateVersion: count.version,
      quantityDeltaScaled: scaled,
      baseQuantityDeltaScaled: scaled,
      conversionNumerator: '1',
      conversionDenominator: '1',
      occurredAt: now.toISOString(),
      effectiveAt: now.toISOString(),
      reasonCode: 'OPENING_BALANCE'
    }

    if (!isStockMovementDraft(draft)) conflict()

    await appendStockLedgerMovement(tx, draft, {
        ...dimension,
        ...cost.movement,
        postedAt: now,
        movementType: 'OPENING',
        sourceType: 'OPENING',
        sourceEventId: draft.sourceEventId,
        sourceDocumentId: count.id,
        sourceLineKey: line.lineKey,
        movementIndex: 0,
        sourceAggregateVersion: count.version,
        sourceDocumentNumber: code,
        stockCountId: count.id,
        quantityDeltaScaled: amount,
        baseQuantityDeltaScaled: amount,
        conversionNumerator: 1n,
        conversionDenominator: 1n,
        occurredAt: now,
        effectiveAt: now,
        reasonCode: 'OPENING_BALANCE',
        actorUserId: actor.userId,
        originDeviceId: actor.deviceId,
        originBranchId: scope.branchId
      }, async inserted => postOpeningJournal(tx, actor, inserted, true))
  }

  await appendInventoryDocumentAudit(tx, actor, {
    legalEntityId: scope.legalEntityId,
    branchId: scope.branchId,
    actionCode: direct ? 'OPENING_OWNER_POST' : 'COUNT_CREATE',
    resourceType: 'STOCK_COUNT',
    before: null,
    after: count,
    fields: [
      'type',
      'status',
      'countCode',
      'expectedLineCount',
      'sourceMovementWatermark',
      'requiresApproval'
    ]
  })

  await appendInventoryDocumentAudit(tx, actor, {
    legalEntityId: scope.legalEntityId,
    branchId: scope.branchId,
    actionCode: direct ? 'OPENING_LINE_POST' : 'COUNT_LINE_MEASURE',
    resourceType: 'STOCK_COUNT_LINE',
    before: null,
    after: line,
    fields: ['status', 'countedQuantityScaled', 'varianceQuantityScaled', 'requiresReview']
  })

  return countToRecord(count)
}

function openingCodeAllocator(tx: Tx, scope: Scope): () => Promise<string> {
  let previous: string | null = null

  return async () => {
    const code =
      previous === null
        ? nextOpeningCode(
            (
              await tx.stockCount.findMany({
                where: {
                  tenantId: scope.tenantId,
                  legalEntityId: scope.legalEntityId,
                  branchId: scope.branchId,
                  countCode: { startsWith: 'OPN-' }
                },
                select: { countCode: true }
              })
            ).map((row) => row.countCode)
          )
        : nextOpeningCode([previous])

    if (!code) conflict()

    previous = code

    return code
  }
}

async function assertOpeningWarehouse(tx: Tx, scope: Scope): Promise<void> {
  const warehouse = await tx.warehouse.findFirst({
    where: {
      tenantId: scope.tenantId,
      legalEntityId: scope.legalEntityId,
      branchId: scope.branchId,
      id: scope.warehouseId,
      status: 'ACTIVE',
      archivedAt: null,
      allowReceiving: true,
      isVirtualWarehouse: false,
      isQuarantineWarehouse: false,
      requireLocationTracking: false,
      requireBinTracking: false
    },
    select: { id: true }
  })

  if (!warehouse) invalid()
}

async function authorizeOpening(
  context: RpcContext,
  input: InventoryBranchScope
): Promise<AuthorizedInventoryActor> {
  const tenantId = await inventoryReadTenant(context)

  const actor = await authorizeInventoryOperation(
    context,
    INVENTORY_PERMISSIONS.COUNTS_MANAGE,
    input.legalEntityId,
    input.branchId
  )

  const catalog = await authorizeProductOperation(context, PRODUCT_PERMISSIONS.VIEW)

  if (
    actor.tenantId !== tenantId ||
    catalog.tenantId !== tenantId ||
    catalog.userId !== actor.userId ||
    catalog.deviceId !== actor.deviceId
  )
    denied()

  return actor
}

async function authorizeDirect(
  context: RpcContext,
  input: InventoryWarehouseScope,
  actor: AuthorizedInventoryActor
): Promise<void> {
  await authorizeOpeningAccounting(context, actor, input.legalEntityId, true)
  const catalog = await authorizeProductOperation(context, PRODUCT_PERMISSIONS.MANAGE)

  if (
    catalog.tenantId !== actor.tenantId ||
    catalog.userId !== actor.userId ||
    catalog.deviceId !== actor.deviceId
  )
    denied()

  for (const permission of [
    INVENTORY_PERMISSIONS.ADJUSTMENTS_MANAGE,
    INVENTORY_PERMISSIONS.MOVEMENTS_POST
  ]) {
    const granted = await authorizeInventoryOperation(
      context,
      permission,
      input.legalEntityId,
      input.branchId
    )

    if (
      granted.tenantId !== actor.tenantId ||
      granted.membershipId !== actor.membershipId ||
      granted.sessionId !== actor.sessionId
    )
      denied()
  }
}

async function directPermitted(
  context: RpcContext,
  input: InventoryWarehouseScope,
  actor: AuthorizedInventoryActor
): Promise<boolean> {
  try {
    await authorizeDirect(context, input, actor)
    return true
  } catch (error) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false

    throw error
  }
}

async function directOwner(
  tx: Tx,
  actor: AuthorizedInventoryActor,
  allowed: boolean
): Promise<boolean> {
  if (!allowed) return false

  try {
    await assertSingleOwner(tx, actor)
    return true
  } catch (error) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false

    throw error
  }
}

function transactionError(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    ['P2002', 'P2034'].includes(error.code)
  )
    conflict()

  throw error
}

export async function prepareProductOpening(
  context: RpcContext,
  productActor: ProductActor,
  input: ProductOpeningStockRequest
): Promise<(tx: Tx, productId: string) => Promise<ProductOpeningStockResult>> {
  const scope: Scope = {
    tenantId: productActor.tenantId,
    legalEntityId: input.legalEntityId,
    branchId: input.branchId,
    warehouseId: input.warehouseId
  }
  let actor: AuthorizedInventoryActor
  let allowed: boolean
  try {
    actor = await authorizeOpening(context, scope)
    const warehouseActor = await authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.VIEW, scope.legalEntityId, scope.branchId)
    if (actor.tenantId !== productActor.tenantId || actor.userId !== productActor.userId ||
      actor.deviceId !== productActor.deviceId || warehouseActor.tenantId !== actor.tenantId ||
      warehouseActor.sessionId !== actor.sessionId || warehouseActor.membershipId !== actor.membershipId ||
      warehouseActor.userId !== actor.userId || warehouseActor.deviceId !== actor.deviceId) denied()
    allowed = await directPermitted(context, scope, actor)
  } catch (error) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') throw new RpcFault('PRODUCT_OPENING_PERMISSION')
    throw error
  }
  return async (tx, productId) => {
    try {
      await assertOpeningWarehouse(tx, scope)
    } catch (error) {
      if (error instanceof RpcFault && error.code === 'INVALID_REQUEST') throw new RpcFault('PRODUCT_OPENING_WAREHOUSE_INVALID')
      throw error
    }
    const direct = await directOwner(tx, actor, allowed)
    const request: InventoryOpeningRequest = {
      legalEntityId: scope.legalEntityId,
      branchId: scope.branchId,
      warehouseId: scope.warehouseId,
      productId,
      type: 'OPENING',
      quantity: input.quantity,
      ...(input.referencePrice === true ? { referencePrice: true as const } : {
        unitCostMinor: input.unitCostMinor, costCurrencyCode: input.costCurrencyCode, ...(input.fx ? { fx: input.fx } : {})
      }),
      description: null,
      ...(direct ? { ownerConfirmed: true as const } : {})
    }
    if (!isInventoryOpeningRequest(request)) throw new RpcFault('PRODUCT_OPENING_QUANTITY_INVALID')
    try {
      const record = await createOpening(tx, actor, request, undefined, undefined, direct, true)
      if (record.status !== (direct ? 'POSTED' : 'IN_PROGRESS')) conflict()
      return { countId: record.id, status: direct ? 'POSTED' : 'IN_PROGRESS' }
    } catch (error) {
      if (error instanceof OperationFault) console.error('[MetaBase] Opening inventory failed:', { requestId: context.requestId, code: error.code, reason: error.reason })
      if (error instanceof RpcFault) {
        if (error.code === 'INVALID_REQUEST') throw new RpcFault('PRODUCT_OPENING_NOT_ELIGIBLE')
        if (error.code === 'CONFLICT') throw new RpcFault('PRODUCT_OPENING_CONFLICT')
        if (error.code === 'ACCESS_DENIED') throw new RpcFault('PRODUCT_OPENING_PERMISSION')
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2034'].includes(error.code)) throw new RpcFault('PRODUCT_OPENING_CONFLICT')
      throw error
    }
  }
}

export const inventoryOpeningService = {
  async reduce(context: RpcContext, input: StockReductionRequest) {
    if (!isStockReductionRequest(input)) invalid()
    const actor = await authorizeOpening(context, input)
    await authorizeDirect(context, input, actor)
    const scope: Scope = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, warehouseId: input.warehouseId }
    const db = await connectDatabase()
    try {
      return await db.$transaction(async tx => {
        await assertSingleOwner(tx, actor)
        await assertOpeningWarehouse(tx, scope)
        const key = `owner-reduce:${input.operationId.toLowerCase()}`
        const prior = await tx.stockCount.findFirst({ where: { tenantId: actor.tenantId, branchId: scope.branchId, idempotencyKey: key } })
        if (prior) {
          const line = await tx.stockCountLine.findFirst({ where: { ...scope, stockCountId: prior.id, productId: input.productId } })
          if (!line || prior.legalEntityId !== scope.legalEntityId || prior.warehouseId !== scope.warehouseId || prior.status !== 'POSTED' || prior.type !== 'CYCLE' || prior.createdById !== actor.userId ||
              line.expectedQuantityScaled === null || line.varianceQuantityScaled === null ||
              rescaleStockQuantity(line.expectedQuantityScaled, line.quantityScale, input.expectedScale).toString() !== input.expectedQuantity ||
              parseOpeningQuantity(input.quantity, line.quantityScale) !== (-line.varianceQuantityScaled).toString()) conflict()
          return { performed: true, productId: input.productId, operationId: input.operationId }
        }
        const { dimension, fractional, step, hasStockHistory } = await resolveDimension(tx, scope, input.productId, actor, true)
        if (!hasStockHistory || await tx.stockCountLine.findFirst({ where: { ...scope, productId: input.productId,
          stockCount: { status: { notIn: ['POSTED', 'CANCELLED'] } } } })) conflict()
        const parsed = parseOpeningQuantity(input.quantity, dimension.quantityScale)
        if (parsed === null || !validOpeningQuantity(parsed, dimension.quantityScale, fractional, step)) invalid()
        const amount = BigInt(parsed)
        const stock = await readVerifiedWeightedAverageStock(tx, actor, {
          ...dimension, conversionNumerator: '1', conversionDenominator: '1', effectiveAt: new Date().toISOString()
        })
        if (stock.quantityScale !== input.expectedScale || stock.quantityScaled.toString() !== input.expectedQuantity) conflict()
        const before = rescaleStockQuantity(stock.quantityScaled, stock.quantityScale, dimension.quantityScale)
        const available = rescaleStockQuantity(stock.availableQuantityScaled, stock.quantityScale, dimension.quantityScale)
        if (amount > available || amount > before) invalid()
        await assertCountVariancePostingEligibility(tx, dimension, -amount)
        const cost = valueAvailableIssue(stock, amount, dimension.quantityScale).totalCostMinor
        const now = await nextOpeningTime(stock.lastMovementPostedAt.getTime())
        const code = await openingCodeAllocator(tx, scope)()
        const count = await tx.stockCount.create({ data: { ...scope, countCode: code, type: 'CYCLE', status: 'POSTED',
          idempotencyKey: key, description: 'Owner stock reduction', freezeExpectedBalance: true,
          requiresApproval: false, includeZeroStockProducts: false, allowRecount: false, snapshotAt: now,
          startedAt: now, startedById: actor.userId, postedAt: now, completedAt: now, postedById: actor.userId,
          expectedLineCount: 1, countedLineCount: 1, varianceLineCount: 1,
          sourceMovementWatermark: `owner-reduce:${stock.lastMovementPostedAt.toISOString()}`,
          sourceLedgerHash: snapshotHash(dimension), createdById: actor.userId, originDeviceId: actor.deviceId },
          select: countSelect })
        const line = await tx.stockCountLine.create({ data: { ...dimension, stockCountId: count.id,
          lineKey: `REDUCE-${input.productId}`, lineNumber: 1, status: 'POSTED',
          expectedQuantityScaled: before, expectedBaseQuantityScaled: before, countedQuantityScaled: before - amount,
          countedBaseQuantityScaled: before - amount, varianceQuantityScaled: -amount, varianceBaseQuantityScaled: -amount,
          countAttemptNumber: 1, isUnexpectedItem: false, requiresReview: false, reasonCode: 'COUNT_VARIANCE',
          varianceReasonCode: 'COUNT_VARIANCE', countedById: actor.userId, firstCountedAt: now, lastCountedAt: now,
          postedAt: now, createdById: actor.userId, originDeviceId: actor.deviceId } })
        const adjustment = await tx.stockAdjustment.create({ data: { ...scope, stockCountId: count.id,
          adjustmentCode: `COUNT-${count.id}`, reason: 'COUNT_VARIANCE', status: 'POSTED', requiresApproval: false,
          description: 'Owner stock reduction', expectedMovementCount: 1, postedMovementCount: 1,
          sourceDocumentType: 'STOCK_COUNT', sourceDocumentId: count.id, sourceEventId: `stock-count:${count.id}:variance`,
          idempotencyKey: `stock-count:${count.id}:variance`, requestedById: actor.userId, requestedAt: now,
          postedById: actor.userId, postedAt: now, effectiveAt: now, createdById: actor.userId, originDeviceId: actor.deviceId } })
        const draft: StockMovementDraft = { ...dimension, movementType: 'COUNT_LOSS', sourceType: 'STOCK_COUNT',
          sourceEventId: `count:${count.id}:owner:${count.version}`, sourceDocumentId: count.id, sourceLineKey: line.lineKey,
          movementIndex: 0, sourceAggregateVersion: count.version, quantityDeltaScaled: (-amount).toString(),
          baseQuantityDeltaScaled: (-amount).toString(), conversionNumerator: '1', conversionDenominator: '1',
          occurredAt: now.toISOString(), effectiveAt: now.toISOString(), reasonCode: 'COUNT_VARIANCE' }
        if (!isStockMovementDraft(draft)) conflict()
        await appendStockLedgerMovement(tx, draft, { ...dimension, movementType: draft.movementType,
          sourceType: draft.sourceType, sourceEventId: draft.sourceEventId, sourceDocumentId: count.id,
          sourceLineKey: line.lineKey, movementIndex: 0, sourceAggregateVersion: count.version,
          sourceDocumentNumber: code, stockCountId: count.id, stockAdjustmentId: adjustment.id,
          quantityDeltaScaled: -amount, baseQuantityDeltaScaled: -amount, conversionNumerator: 1n, conversionDenominator: 1n,
          totalCostMinor: cost, costCurrencyCode: stock.currencyCode, valuationMethodSnapshot: 'WEIGHTED_AVERAGE',
          occurredAt: now, effectiveAt: now, postedAt: now, reasonCode: 'COUNT_VARIANCE',
          actorUserId: actor.userId, originDeviceId: actor.deviceId, originBranchId: scope.branchId }, async movement => postOwnerReductionJournal(tx, actor, movement))
        await appendInventoryDocumentAudit(tx, actor, { legalEntityId: scope.legalEntityId, branchId: scope.branchId,
          actionCode: 'COUNT_OWNER_ADJUSTMENT_POST', resourceType: 'STOCK_ADJUSTMENT', before: null,
          after: adjustment, fields: ['status', 'requiresApproval', 'postedMovementCount', 'description'] })
        await appendInventoryDocumentAudit(tx, actor, { legalEntityId: scope.legalEntityId, branchId: scope.branchId,
          actionCode: 'COUNT_CREATE', resourceType: 'STOCK_COUNT', before: null, after: count,
          fields: ['type', 'status', 'countCode', 'expectedLineCount', 'requiresApproval'] })
        await appendInventoryDocumentAudit(tx, actor, { legalEntityId: scope.legalEntityId, branchId: scope.branchId,
          actionCode: 'COUNT_LINE_MEASURE', resourceType: 'STOCK_COUNT_LINE', before: null, after: line,
          fields: ['status', 'countedQuantityScaled', 'varianceQuantityScaled', 'requiresReview'] })
        return { performed: true, productId: input.productId, operationId: input.operationId }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20000 })
    } catch (error) { return transactionError(error) }
  },

  async reset(context: RpcContext, input: StockResetRequest) {
    if (!isStockResetRequest(input)) invalid()
    const actor = await authorizeOpening(context, input)
    await authorizeDirect(context, input, actor)
    const { legalEntityId, branchId, warehouseId, productId } = input
    const warehouse = { legalEntityId, branchId, warehouseId }
    const scope = { tenantId: actor.tenantId, ...warehouse }
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await assertSingleOwner(tx, actor)
      const targetWarehouse = await tx.warehouse.findFirst({ where: {
        tenantId: actor.tenantId, legalEntityId, branchId, id: warehouseId, status: 'ACTIVE', archivedAt: null
      }, select: { id: true } })
      if (!targetWarehouse) invalid()
      const product = await tx.product.findFirst({
        where: { id: productId, tenantId: actor.tenantId, isSystemProtected: false },
        select: { version: true }
      })
      if (!product || await tx.stockReservation.count({ where: { ...scope, productId } }) ||
        await tx.stockAllocation.count({ where: { ...scope, productId } })) conflict()
      const plan = await inspectOpeningPurge(tx, context, actor, productId, warehouse)
      if (plan.balances.length > 1) conflict()
      const balance = plan.balances[0]
      const fingerprint = createHash('sha256').update(JSON.stringify([
        scope, productId, product.version, actor.userId, plan.evidence
      ])).digest('hex')
      const preview = { productId, warehouseId, fingerprint, count: plan.lines.length,
        quantity: balance?.onHandQuantityScaled.toString() ?? '0', scale: balance?.quantityScale ?? 0 }
      if (input.fingerprint === null) return { ...preview, performed: false }
      if (input.fingerprint !== fingerprint) conflict()
      await purgeVerifiedOpening(tx, actor, plan)
      if (await tx.stockBalance.count({ where: { ...scope, productId } }) ||
        await tx.stockMovement.count({ where: { ...scope, productId } }) ||
        await tx.stockCountLine.count({ where: { ...scope, productId } })) conflict()
      return { ...preview, performed: true }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20000 })
  },

  async currencies(context: RpcContext, input: InventoryBranchScope) {
    const actor = await authorizeOpening(context, input)
    const db = await connectDatabase()
    return db.$transaction(tx => readOpeningCurrencies(tx, {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId
    }))
  },

  async options(
    context: RpcContext,
    input: InventoryOpeningOptionsRequest
  ): Promise<InventoryOpeningOptionsResult> {
    if (!isInventoryOpeningOptionsRequest(input)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const actor = await authorizeOpening(context, input)
    const allowed = await directPermitted(context, input, actor)

    const scope: Scope = {
      tenantId: actor.tenantId,
      legalEntityId: input.legalEntityId,
      branchId: input.branchId,
      warehouseId: input.warehouseId
    }

    const db = await connectDatabase()

    return db.$transaction(
      async (tx) => {
        await assertOpeningWarehouse(tx, scope)

        const direct = await directOwner(tx, actor, allowed)

        return listOpeningOptions(tx, actor.tenantId, input, direct, actor)
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      }
    )
  },

  async createBatch(
    context: RpcContext,
    input: InventoryOpeningBatchRequest
  ): Promise<InventoryOpeningBatchResult> {
    if (!isInventoryOpeningBatchRequest(input)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const actor = await authorizeOpening(context, input)
    const allowed = await directPermitted(context, input, actor)

    const scope: Scope = {
      tenantId: actor.tenantId,
      legalEntityId: input.legalEntityId,
      branchId: input.branchId,
      warehouseId: input.warehouseId
    }

    const db = await connectDatabase()

    try {
      return await db.$transaction(
        async (tx) => {
          await assertOpeningWarehouse(tx, scope)

          const direct = await directOwner(tx, actor, allowed)
          const operationId = input.operationId?.toLowerCase()
          if (operationId) {
            // Bind an operation to the entire set of products and the warehouse.
            // Replaying a subset or changing product IDs must never insert another line.
            const prefix = `opening-add:${operationId}:`
            const existing = await tx.stockCount.findMany({
              where: { tenantId: actor.tenantId, branchId: scope.branchId, idempotencyKey: { startsWith: prefix } },
              select: { idempotencyKey: true, legalEntityId: true, warehouseId: true },
              take: input.items.length + 1
            })
            if (existing.length) {
              const keys = new Set(input.items.map(item => prefix + item.productId))
              if (!direct || existing.length !== keys.size || existing.some(count =>
                count.legalEntityId !== scope.legalEntityId || count.warehouseId !== scope.warehouseId ||
                !count.idempotencyKey || !keys.has(count.idempotencyKey))) conflict()
            }
          }
          const allocateCode = openingCodeAllocator(tx, scope)

          const items: InventoryOpeningBatchResult['items'][number][] = []

          for (const row of input.items) {
            const record = await createOpening(
              tx,
              actor,
              {
                legalEntityId: scope.legalEntityId,
                branchId: scope.branchId,
                warehouseId: scope.warehouseId,
                type: 'OPENING',
                productId: row.productId,
                quantity: row.quantity,
                ...(row.referencePrice === true ? { referencePrice: true as const } : {
                  unitCostMinor: row.unitCostMinor, costCurrencyCode: row.costCurrencyCode, ...(row.fx ? { fx: row.fx } : {})
                }),
                description: input.description,
                ...(direct ? { ownerConfirmed: true as const } : {})
              },
              row,
              allocateCode,
              direct,
              false,
              operationId
            )

            items.push({
              productId: row.productId,
              record
            })
          }

          return { items }
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          timeout: 20_000
        }
      )
    } catch (error) {
      if (error instanceof OperationFault) console.error('[MetaBase] Opening inventory failed:', { requestId: context.requestId, code: error.code, reason: error.reason })
      return transactionError(error)
    }
  },

  async create(context: RpcContext, input: InventoryOpeningRequest) {
    if (!isInventoryOpeningRequest(input)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const actor = await authorizeOpening(context, input)

    if (input.ownerConfirmed === true) {
      await authorizeDirect(context, input, actor)
    }

    const db = await connectDatabase()

    try {
      return await db.$transaction(
        async (tx) => {
          await assertOpeningWarehouse(tx, {
            tenantId: actor.tenantId,
            legalEntityId: input.legalEntityId,
            branchId: input.branchId,
            warehouseId: input.warehouseId
          })

          return createOpening(tx, actor, input)
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error) {
      if (error instanceof OperationFault) console.error('[MetaBase] Opening inventory failed:', { requestId: context.requestId, code: error.code, reason: error.reason })
      return transactionError(error)
    }
  }
}
