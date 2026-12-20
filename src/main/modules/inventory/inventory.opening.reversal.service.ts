// Cancel only pristine opening stock; never erase a posted movement or journal.
import type { Prisma, StockMovement } from '../../../../generated/prisma/client'
import { OperationFault } from '../../platform/ipc/operation-fault'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { ProductActor } from '../products/products.permissions'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from './inventory.permission-definitions'
import { authorizeWarehouseOperation, WAREHOUSE_PERMISSIONS } from '../warehouses/warehouses.permission-definitions'
import { authorizeOpeningAccounting, OPENING_CORRECTION, prepareOpeningReversalJournal, postOpeningReversalJournal, verifyOpeningReversalCost } from './inventory.opening.valuation'
import { applyInventoryMovementProjection, rescaleStockQuantity } from './inventory.balances.projection'
import { deriveStockBalanceKey } from '../../../shared/contracts/stock-balances'
import { isStockMovementDraft } from '../../../shared/contracts/stock-movements'
import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'

type Tx = Prisma.TransactionClient
const blocked = (): never => { throw new RpcFault('PRODUCT_DELETE_INVENTORY') }
type Scope = { legalEntityId: string; branchId: string }

async function prepareJournal(tx: Tx, actor: Awaited<ReturnType<typeof authorize>>, movement: StockMovement, now: Date) {
  try { return await prepareOpeningReversalJournal(tx, actor, movement, now) }
  catch (error) {
    if (error instanceof OperationFault) throw new RpcFault('PRODUCT_DELETE_INVENTORY')
    throw error
  }
}

async function authorize(context: RpcContext, actor: ProductActor, scope: Scope, posted: boolean) {
  const permissions = [INVENTORY_PERMISSIONS.COUNTS_MANAGE, ...(posted ? [
    INVENTORY_PERMISSIONS.ADJUSTMENTS_MANAGE, INVENTORY_PERMISSIONS.MOVEMENTS_POST] : [])]
  const grants = await Promise.all(permissions.map(p => authorizeInventoryOperation(context, p, scope.legalEntityId, scope.branchId)))
  const primary = grants[0]
  const warehouse = await authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.VIEW, scope.legalEntityId, scope.branchId)
  for (const grant of [...grants, warehouse]) {
    if (grant.tenantId !== actor.tenantId || grant.userId !== actor.userId || grant.deviceId !== actor.deviceId ||
      grant.sessionId !== primary.sessionId || grant.membershipId !== primary.membershipId) throw new RpcFault('ACCESS_DENIED')
  }
  if (posted) await authorizeOpeningAccounting(context, primary, scope.legalEntityId, false)
  return primary
}

export async function inspectOpeningCancellation(tx: Tx, context: RpcContext, actor: ProductActor, productId: string) {
  const scope = { tenantId: actor.tenantId, productId }
  const [lines, moves, balances, product] = await Promise.all([
    tx.stockCountLine.findMany({ where: scope, include: { stockCount: { include: { _count: { select: { lines: true, movements: true, adjustments: true } } } } }, orderBy: { id: 'asc' }, take: 101 }),
    tx.stockMovement.findMany({ where: scope, orderBy: { id: 'asc' }, take: 101 }),
    tx.stockBalance.findMany({ where: scope, orderBy: { id: 'asc' }, take: 101 }),
    tx.product.findFirst({ where: { tenantId: actor.tenantId, id: productId }, select: { baseUnitId: true } })
  ])
  if (!product || lines.length > 100 || moves.length > 100 || balances.length > 100) return blocked()
  const pending: { id: string; lineId: string; version: number; lineVersion: number }[] = []
  const posted: StockMovement[] = []
  const balanceIds = new Set<string>()
  const movementIds = new Set<string>()
  const evidence: (string | number)[][] = []
  const now = new Date()
  for (const line of lines) {
    const count = line.stockCount
    if (count.type !== 'OPENING' || count._count.lines !== 1 || line.unitId !== product.baseUnitId ||
      line.storageLocationId || line.storageBinId || line.lotId || line.serialNumberId ||
      !count.sourceLedgerHash || line.expectedQuantityScaled !== 0n || line.expectedBaseQuantityScaled !== 0n ||
      line.countedQuantityScaled === null || line.countedQuantityScaled <= 0n ||
      count.expectedLineCount !== 1 || count.countedLineCount !== 1 || count.varianceLineCount !== 1) return blocked()
    if (count.status === 'IN_PROGRESS' && line.status === 'REVIEW_REQUIRED' && count.requiresApproval &&
      count.sourceMovementWatermark === `opening:v1:${count.sourceLedgerHash}` &&
      !count.approvalReference && !count.approvedById && !count.approvedAt && !count.submittedAt &&
      !count.postedAt && !line.postedAt && !line.reviewedAt && count._count.adjustments === 0 && count._count.movements === 0) {
      await authorize(context, actor, count, false)
      pending.push({ id: count.id, lineId: line.id, version: count.version, lineVersion: line.version })
      evidence.push([count.id, count.version, line.id, line.version, line.countedQuantityScaled.toString(), line.quantityScale, line.openingUnitCostMinor?.toString() ?? '', line.openingCostCurrencyCode ?? '', line.openingFxSnapshot ?? ''])
      continue
    }
    if (count.status !== 'POSTED' || line.status !== 'POSTED' || count._count.movements !== 1) return blocked()
    const matches = moves.filter(m => m.stockCountId === count.id && m.sourceLineKey === line.lineKey)
    const move = matches[0]
    if (matches.length !== 1 || !move || movementIds.has(move.id) || move.movementType !== 'OPENING' || move.reversesMovementId ||
      move.salesInvoiceId || move.salesReturnId || move.purchaseInvoiceId || move.purchaseReturnId || move.goodsReceiptId || move.stockTransferId ||
      move.storageLocationId || move.storageBinId || move.lotId || move.serialNumberId || move.unitId !== product.baseUnitId ||
      move.conversionNumerator !== 1n || move.conversionDenominator !== 1n ||
      move.quantityDeltaScaled <= 0n || move.baseQuantityDeltaScaled <= 0n ||
      count._count.adjustments !== (move.sourceType === 'OPENING' ? 0 : 1) ||
      await tx.stockMovement.count({ where: { tenantId: actor.tenantId, reversesMovementId: move.id } })) return blocked()
    const authorized = await authorize(context, actor, move, true)
    const basis = await prepareJournal(tx, authorized, move, now)
    const matching = balances.filter(b => b.legalEntityId === move.legalEntityId && b.branchId === move.branchId &&
      b.warehouseId === move.warehouseId && b.balanceKey === deriveStockBalanceKey(move))
    const balance = matching[0]
    if (matching.length !== 1 || !balance || balanceIds.has(balance.id) || balance.status !== 'CURRENT' ||
      balance.storageLocationId || balance.storageBinId || balance.lotId ||
      balance.unitId !== move.unitId || balance.productVariantId !== move.productVariantId ||
      balance.sourceMovementCount !== 1n || balance.lastMovementId !== move.id || balance.lastMovementEventId !== move.eventId ||
      balance.lastMovementPostedAt?.getTime() !== move.postedAt.getTime() || balance.sourceEventWatermark !== move.sourceEventId ||
      balance.inventoryValueMinor !== null || balance.valuationCurrencyCode !== null || balance.valuationMethodSnapshot !== null ||
      balance.sourceLedgerHash !== null || balance.failureReasonCode !== null ||
      balance.onHandQuantityScaled !== rescaleStockQuantity(move.quantityDeltaScaled, move.quantityScale, balance.quantityScale) ||
      balance.onHandQuantityScaled !== rescaleStockQuantity(move.baseQuantityDeltaScaled, move.baseQuantityScale, balance.quantityScale) ||
      balance.availableQuantityScaled !== balance.onHandQuantityScaled || balance.reservedQuantityScaled !== 0n ||
      balance.quarantinedQuantityScaled !== 0n || balance.damagedQuantityScaled !== 0n) return blocked()
    movementIds.add(move.id)
    balanceIds.add(balance.id)
    posted.push(move)
    evidence.push([count.id, count.version, line.id, line.version, move.id, move.eventId, balance.id,
      balance.projectionVersion, balance.onHandQuantityScaled.toString(), basis.original.id, basis.original.version, basis.amount.toString(), basis.original.postingHash!])
  }
  if (movementIds.size !== moves.length) return blocked()
  return { pending, posted, balanceIds: [...balanceIds], evidence }
}

export type OpeningCancellation = Awaited<ReturnType<typeof inspectOpeningCancellation>>

export async function cancelProductOpening(tx: Tx, context: RpcContext, actor: ProductActor, plan: OpeningCancellation) {
  const evidence: { openingId: string; reversalId: string; journalId: string }[] = []
  for (const pending of plan.pending) {
    if ((await tx.stockCountLine.deleteMany({ where: { tenantId: actor.tenantId, id: pending.lineId, stockCountId: pending.id,
      version: pending.lineVersion, status: 'REVIEW_REQUIRED' } })).count !== 1 ||
      (await tx.stockCount.deleteMany({ where: { tenantId: actor.tenantId, id: pending.id, version: pending.version,
        type: 'OPENING', status: 'IN_PROGRESS' } })).count !== 1) return blocked()
  }
  for (const opening of plan.posted) {
    const authorized = await authorize(context, actor, opening, true)
    const now = new Date()
    const prepared = await prepareJournal(tx, authorized, opening, now)
    const dimension = { tenantId: opening.tenantId, legalEntityId: opening.legalEntityId, branchId: opening.branchId,
      warehouseId: opening.warehouseId, productId: opening.productId, productVariantId: opening.productVariantId,
      unitId: opening.unitId, storageLocationId: null, storageBinId: null, lotId: null }
    const draft: StockMovementDraft = { ...dimension, movementType: 'REVERSAL', sourceType: 'OTHER',
      sourceDocumentId: opening.id, sourceEventId: `opening-reversal:${opening.id}`, sourceLineKey: opening.sourceLineKey,
      movementIndex: 0, quantityDeltaScaled: (-opening.quantityDeltaScaled).toString(), quantityScale: opening.quantityScale,
      baseQuantityDeltaScaled: (-opening.baseQuantityDeltaScaled).toString(), baseQuantityScale: opening.baseQuantityScale,
      conversionNumerator: '1', conversionDenominator: '1', occurredAt: now.toISOString(), effectiveAt: now.toISOString(),
      reversesMovementId: opening.id, reasonCode: OPENING_CORRECTION, reversalReasonCode: OPENING_CORRECTION }
    if (!isStockMovementDraft(draft)) return blocked()
    const reversal = await tx.stockMovement.create({ data: {
      ...dimension, movementType: draft.movementType, sourceType: draft.sourceType, sourceDocumentId: draft.sourceDocumentId,
      sourceEventId: draft.sourceEventId, sourceLineKey: draft.sourceLineKey, movementIndex: 0,
      quantityDeltaScaled: -opening.quantityDeltaScaled, quantityScale: opening.quantityScale,
      baseQuantityDeltaScaled: -opening.baseQuantityDeltaScaled, baseQuantityScale: opening.baseQuantityScale,
      conversionNumerator: 1n, conversionDenominator: 1n, reversesMovementId: opening.id,
      reasonCode: OPENING_CORRECTION, reversalReasonCode: OPENING_CORRECTION,
      unitCostScaled: opening.unitCostScaled, unitCostScale: opening.unitCostScale, totalCostMinor: opening.totalCostMinor,
      costCurrencyCode: opening.costCurrencyCode, valuationMethodSnapshot: opening.valuationMethodSnapshot,
      occurredAt: now, effectiveAt: now, postedAt: now, actorUserId: actor.userId, originDeviceId: actor.deviceId, originBranchId: opening.branchId
    } })
    const journalId = await postOpeningReversalJournal(tx, authorized, opening, reversal, prepared)
    await applyInventoryMovementProjection(tx, draft, reversal)
    await verifyOpeningReversalCost(tx, opening, reversal, opening.costCurrencyCode!, now.getTime())
    const balance = await tx.stockBalance.findFirst({ where: { ...dimension, balanceKey: deriveStockBalanceKey(dimension) } })
    if (!balance || balance.status !== 'CURRENT' || balance.sourceMovementCount !== 2n ||
      balance.lastMovementId !== reversal.id || balance.onHandQuantityScaled !== 0n || balance.availableQuantityScaled !== 0n ||
      balance.reservedQuantityScaled !== 0n || balance.quarantinedQuantityScaled !== 0n || balance.damagedQuantityScaled !== 0n) return blocked()
    evidence.push({ openingId: opening.id, reversalId: reversal.id, journalId })
  }
  return evidence
}
