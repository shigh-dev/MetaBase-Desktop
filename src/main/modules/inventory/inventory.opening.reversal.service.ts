// src/main/modules/inventory/inventory.opening.reversal.service.ts
import { appendStockLedgerMovement } from './inventory.stock-ledger.service'
// Cancel only pristine opening stock; never erase a posted movement or journal.
import { appendInventoryDocumentAudit } from './inventory.documents.audit'
import type { AuthorizedInventoryActor } from './inventory.permission-definitions'
import { readVerifiedWeightedAverageStock } from './inventory.weighted-average-cost.service'
import type { Prisma, StockMovement } from '../../../../generated/prisma/client'
import { OperationFault } from '../../platform/ipc/operation-fault'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { ProductActor } from '../products/products.permissions'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from './inventory.permission-definitions'
import { authorizeWarehouseOperation, WAREHOUSE_PERMISSIONS } from '../warehouses/warehouses.permission-definitions'
import { authorizeOpeningAccounting, OPENING_CORRECTION, nextOpeningTime, prepareOpeningReversalJournal, postOpeningReversalJournal, verifyOpeningReversalCost } from './inventory.opening.valuation'
import { rescaleStockQuantity } from './inventory.balances.projection'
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

export async function inspectOpeningCancellation(tx: Tx, context: RpcContext, actor: ProductActor, productId: string, warehouse?: Scope & { warehouseId: string }) {
  const scope = { tenantId: actor.tenantId, productId, ...warehouse }
  const [lines, moves, balances, product] = await Promise.all([
    tx.stockCountLine.findMany({ where: scope, include: { stockCount: { include: { _count: { select: { lines: true, movements: true, adjustments: true } } } } }, orderBy: { id: 'asc' }, take: 101 }),
    tx.stockMovement.findMany({ where: scope, orderBy: { id: 'asc' }, take: 101 }),
    tx.stockBalance.findMany({ where: scope, orderBy: { id: 'asc' }, take: 101 }),
    tx.product.findFirst({ where: { tenantId: actor.tenantId, id: productId }, select: { baseUnitId: true } })
  ])
  if (!product || lines.length > 100 || moves.length > 100 || balances.length > 100) return blocked()
  const pending: { id: string; lineId: string; version: number; lineVersion: number }[] = []
  const posted: StockMovement[] = []
  const groups = new Map<string, { balance: (typeof balances)[number]; entries: {
    movement: StockMovement; before: bigint; key: string | null
  }[] }>()
  const movementIds = new Set<string>()
  const evidence: (string | number)[][] = []
  const now = new Date()
  // Previous corrections are immutable. Recheck the whole ledger before
  // excluding linked pairs from the next reset.
  const closed = new Map<string, number>()
  for (const move of moves) {
    if (move.movementType !== 'REVERSAL') continue
    const original = moves.find(row => row.id === move.reversesMovementId)
    if (!original || original.movementType !== 'OPENING' || !original.stockCountId ||
      !lines.some(line => line.stockCountId === original.stockCountId) ||
      movementIds.has(original.id)) return blocked()
    const balance = balances.find(b => b.warehouseId === original.warehouseId &&
      b.balanceKey === deriveStockBalanceKey(original))
    if (!balance) return blocked()
    if (!closed.has(balance.id)) {
      const grant = await authorize(context, actor, original, true)
      const stock = await readVerifiedWeightedAverageStock(tx, grant, {
        ...original, effectiveAt: now.toISOString(), conversionNumerator: '1', conversionDenominator: '1'
      })
      if (stock.quantityScaled !== stock.availableQuantityScaled || balance.reservedQuantityScaled !== 0n)
        return blocked()
    }
    closed.set(balance.id, (closed.get(balance.id) ?? 0) + 2)
    movementIds.add(original.id)
    movementIds.add(move.id)
    evidence.push([original.id, move.id, balance.id, balance.projectionVersion])
  }
  for (const line of lines) {
    if (moves.some(m => m.stockCountId === line.stockCountId && movementIds.has(m.id))) continue
    const count = line.stockCount
    if (count.type !== 'OPENING' || count._count.lines !== 1 || line.unitId !== product.baseUnitId ||
      line.storageLocationId || line.storageBinId || line.lotId || line.serialNumberId ||
      !count.sourceLedgerHash || line.expectedQuantityScaled === null || line.expectedQuantityScaled < 0n ||
      line.expectedBaseQuantityScaled !== line.expectedQuantityScaled ||
      line.countedQuantityScaled === null || line.countedQuantityScaled <= 0n ||
      count.expectedLineCount !== 1 || count.countedLineCount !== 1 || count.varianceLineCount !== 1) return blocked()
    if (count.status === 'IN_PROGRESS' && line.status === 'REVIEW_REQUIRED' && count.requiresApproval &&
      line.expectedQuantityScaled === 0n &&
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
    if (matching.length !== 1 || !balance || balance.status !== 'CURRENT' ||
      balance.storageLocationId || balance.storageBinId || balance.lotId ||
      balance.unitId !== move.unitId || balance.productVariantId !== move.productVariantId ||
      balance.inventoryValueMinor !== null || balance.valuationCurrencyCode !== null || balance.valuationMethodSnapshot !== null ||
      balance.sourceLedgerHash !== null || balance.failureReasonCode !== null ||
      balance.availableQuantityScaled !== balance.onHandQuantityScaled || balance.reservedQuantityScaled !== 0n ||
      balance.quarantinedQuantityScaled !== 0n || balance.damagedQuantityScaled !== 0n) return blocked()
    movementIds.add(move.id)
    const group = groups.get(balance.id) ?? { balance, entries: [] }
    group.entries.push({ movement: move, before: line.expectedQuantityScaled, key: count.idempotencyKey })
    groups.set(balance.id, group)
    posted.push(move)
    evidence.push([count.id, count.version, line.id, line.version, move.id, move.eventId, balance.id,
      balance.projectionVersion, balance.onHandQuantityScaled.toString(), basis.original.id, basis.original.version, basis.amount.toString(), basis.original.postingHash!])
  }
  if (movementIds.size !== moves.length) return blocked()
  for (const { balance, entries } of groups.values()) {
    entries.sort((a, b) => a.movement.postedAt.getTime() - b.movement.postedAt.getTime())
    const last = entries[entries.length - 1].movement
    if (balance.sourceMovementCount !== BigInt(entries.length + (closed.get(balance.id) ?? 0)) || balance.lastMovementId !== last.id ||
      balance.lastMovementEventId !== last.eventId || balance.lastMovementPostedAt?.getTime() !== last.postedAt.getTime() ||
      balance.sourceEventWatermark !== last.sourceEventId) return blocked()
    let quantity = 0n
    let time = -1
    for (const { movement, before, key } of entries) {
      if (movement.postedAt.getTime() <= time || (time >= 0 && !key?.startsWith('opening-add:')) ||
        rescaleStockQuantity(before, movement.quantityScale, balance.quantityScale) !== quantity) return blocked()
      const delta = rescaleStockQuantity(movement.quantityDeltaScaled, movement.quantityScale, balance.quantityScale)
      if (delta !== rescaleStockQuantity(movement.baseQuantityDeltaScaled, movement.baseQuantityScale, balance.quantityScale))
        return blocked()
      quantity += delta
      time = movement.postedAt.getTime()
    }
    if (balance.onHandQuantityScaled !== quantity) return blocked()
  }
  // Reverse the most recent contribution first, keeping the projection valid at every step.
  posted.sort((a, b) => b.postedAt.getTime() - a.postedAt.getTime())
  return { pending, posted, movementCount: moves.length, lineCount: lines.length,
    balanceIds: [...new Set([...groups.keys(), ...closed.keys()])], evidence }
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
  const groupKey = (row: StockMovement) =>
    JSON.stringify([row.legalEntityId, row.branchId, row.warehouseId, deriveStockBalanceKey(row)])
  const progress = new Map<string, { total: number; reversed: number; lastTime: number }>()
  for (const row of plan.posted) {
    const key = groupKey(row)
    const group = progress.get(key) ?? { total: 0, reversed: 0, lastTime: row.postedAt.getTime() }
    group.total += 1
    progress.set(key, group)
  }
  for (const opening of plan.posted) {
    const group = progress.get(groupKey(opening))
    if (!group) return blocked()
    const authorized = await authorize(context, actor, opening, true)
    const now = await nextOpeningTime(group.lastTime)
    group.lastTime = now.getTime()
    const prepared = await prepareJournal(tx, authorized, opening, now)
    const dimension = { tenantId: opening.tenantId, legalEntityId: opening.legalEntityId, branchId: opening.branchId,
      warehouseId: opening.warehouseId, productId: opening.productId, productVariantId: opening.productVariantId,
      unitId: opening.unitId, storageLocationId: null, storageBinId: null, lotId: null }
    const previous = await tx.stockBalance.findFirst({ where: { ...dimension, balanceKey: deriveStockBalanceKey(dimension) } })
    if (!previous) return blocked()
    const draft: StockMovementDraft = { ...dimension, movementType: 'REVERSAL', sourceType: 'OTHER',
      sourceDocumentId: opening.id, sourceEventId: `opening-reversal:${opening.id}`, sourceLineKey: opening.sourceLineKey,
      movementIndex: 0, quantityDeltaScaled: (-opening.quantityDeltaScaled).toString(), quantityScale: opening.quantityScale,
      baseQuantityDeltaScaled: (-opening.baseQuantityDeltaScaled).toString(), baseQuantityScale: opening.baseQuantityScale,
      conversionNumerator: '1', conversionDenominator: '1', occurredAt: now.toISOString(), effectiveAt: now.toISOString(),
      reversesMovementId: opening.id, reasonCode: OPENING_CORRECTION, reversalReasonCode: OPENING_CORRECTION }
    if (!isStockMovementDraft(draft)) return blocked()
    const { movement: reversal, evidence: journalId } = await appendStockLedgerMovement(tx, draft, {
      ...dimension, movementType: draft.movementType, sourceType: draft.sourceType, sourceDocumentId: draft.sourceDocumentId,
      sourceEventId: draft.sourceEventId, sourceLineKey: draft.sourceLineKey, movementIndex: 0,
      quantityDeltaScaled: -opening.quantityDeltaScaled, quantityScale: opening.quantityScale,
      baseQuantityDeltaScaled: -opening.baseQuantityDeltaScaled, baseQuantityScale: opening.baseQuantityScale,
      conversionNumerator: 1n, conversionDenominator: 1n, reversesMovementId: opening.id,
      reasonCode: OPENING_CORRECTION, reversalReasonCode: OPENING_CORRECTION,
      unitCostScaled: opening.unitCostScaled, unitCostScale: opening.unitCostScale, totalCostMinor: opening.totalCostMinor,
      costCurrencyCode: opening.costCurrencyCode, valuationMethodSnapshot: opening.valuationMethodSnapshot,
      occurredAt: now, effectiveAt: now, postedAt: now, actorUserId: actor.userId, originDeviceId: actor.deviceId, originBranchId: opening.branchId
    }, async reversal => postOpeningReversalJournal(tx, authorized, opening, reversal, prepared))
    if (journalId === undefined) return blocked()
    await verifyOpeningReversalCost(tx, opening, reversal, opening.costCurrencyCode!, now.getTime())
    const balance = await tx.stockBalance.findFirst({ where: { ...dimension, balanceKey: deriveStockBalanceKey(dimension) } })
    group.reversed += 1
    if (!balance || balance.status !== 'CURRENT' || balance.sourceMovementCount !== previous.sourceMovementCount + 1n ||
      balance.lastMovementId !== reversal.id || balance.availableQuantityScaled !== balance.onHandQuantityScaled ||
      (group.reversed === group.total ? balance.onHandQuantityScaled !== 0n : balance.onHandQuantityScaled <= 0n) ||
      balance.reservedQuantityScaled !== 0n || balance.quarantinedQuantityScaled !== 0n || balance.damagedQuantityScaled !== 0n) return blocked()
    evidence.push({ openingId: opening.id, reversalId: reversal.id, journalId })
  }
  return evidence
}

// A destructive correction is restricted to a verified, isolated opening history.
// No sales, purchases, transfers or shared accounting entries are erased here.
export async function inspectOpeningPurge(tx: Tx, context: RpcContext, actor: ProductActor,
  productId: string, warehouse: Scope & { warehouseId: string }) {
  const scope = { tenantId: actor.tenantId, productId, ...warehouse }
  const plan = await inspectOpeningCancellation(tx, context, actor, productId, warehouse)
  const moves = await tx.stockMovement.findMany({ where: scope, orderBy: { id: 'asc' } })
  const lines = await tx.stockCountLine.findMany({ where: scope, include: { stockCount: true }, orderBy: { id: 'asc' } })
  const balances = await tx.stockBalance.findMany({ where: scope, orderBy: { id: 'asc' } })
  if (!lines.length || moves.length !== plan.movementCount || lines.length !== plan.lineCount ||
    balances.length !== plan.balanceIds.length || balances.some(b => !plan.balanceIds.includes(b.id))) return blocked()
  const moveIds = moves.map(m => m.id)
  const entity = { tenantId: actor.tenantId, legalEntityId: warehouse.legalEntityId }
  const journals = await tx.journalEntry.findMany({
    where: { ...entity, branchId: warehouse.branchId, sourceType: 'OPENING_BALANCE', sourceDocumentId: { in: moveIds } },
    include: { lines: true }, orderBy: { id: 'asc' }
  })
  if (journals.length !== moves.length || new Set(journals.map(j => j.sourceDocumentId)).size !== moves.length ||
    journals.some(j => !j.postedAt || !['POSTED', 'REVERSED'].includes(j.status) || j.lines.length !== 2 ||
      j.lines.some(l => l.partyAccountId !== null))) return blocked()
  if (await tx.journalEntry.count({ where: { ...entity, sourceDocumentId: { in: moveIds },
    id: { notIn: journals.map(j => j.id) } } })) return blocked()
  const periodIds = [...new Set(journals.map(j => j.accountingPeriodId))]
  const accountIds = [...new Set(journals.flatMap(j => j.lines.map(l => l.ledgerAccountId)))]
  const periods = await tx.accountingPeriod.findMany({ where: { ...entity, id: { in: periodIds } }, orderBy: { id: 'asc' } })
  const accounts = await tx.ledgerAccount.findMany({ where: { ...entity, id: { in: accountIds } }, orderBy: { id: 'asc' } })
  if (periods.length !== periodIds.length || accounts.length !== accountIds.length ||
    accounts.some(a => a.version >= 2147483647)) return blocked()
  for (const period of periods) {
    const removed = BigInt(journals.filter(j => j.accountingPeriodId === period.id).length)
    if (period.status !== 'OPEN' || period.closedAt || period.lockedAt || period.softClosedAt ||
      period.version >= 2147483647 || period.postedEntryCount < removed ||
      period.expectedEntryCount < period.postedEntryCount) return blocked()
    const year = await tx.fiscalYear.findFirst({ where: { ...entity, id: period.fiscalYearId, status: 'OPEN' } })
    if (!year || year.closedAt || year.lockedAt || year.closingStartedAt) return blocked()
  }
  const adjustments = await tx.stockAdjustment.findMany({ where: {
    ...entity, branchId: warehouse.branchId, warehouseId: warehouse.warehouseId,
    stockCountId: { in: lines.map(l => l.stockCountId) }
  }, orderBy: { id: 'asc' } })
  if (adjustments.some(a => !moves.some(m => m.stockAdjustmentId === a.id))) return blocked()
  const evidence = [plan.evidence, lines.map(l => [l.id, l.version, l.stockCountId, l.stockCount.version]),
    moves.map(m => [m.id, m.eventId]), balances.map(b => [b.id, b.projectionVersion]),
    journals.map(j => [j.id, j.version, j.postingHash]), periods.map(p => [p.id, p.version]),
    accounts.map(a => [a.id, a.version]), adjustments.map(a => [a.id, a.version])]
  return { scope, entity, plan, moves, lines, balances, journals, periods, accounts, adjustments, evidence }
}

export async function purgeVerifiedOpening(tx: Tx, actor: AuthorizedInventoryActor,
  p: Awaited<ReturnType<typeof inspectOpeningPurge>>) {
  const { scope, entity, moves, lines, balances, journals, periods, accounts, adjustments } = p
  const journalIds = journals.map(j => j.id)
  const moveIds = moves.map(m => m.id)
  const countIds = [...new Set(lines.map(l => l.stockCountId))]
  const exact = (actual: number, expected: number) => { if (actual !== expected) blocked() }
  // Referential restrictions remain enabled. A dependency outside the verified set
  // causes the surrounding transaction to roll back instead of being cascaded.
  exact((await tx.journalLine.deleteMany({ where: { ...entity, journalEntryId: { in: journalIds } } })).count,
    journals.reduce((n,j) => n + j.lines.length, 0))
  const reversalJournals = journals.filter(j => j.reversesJournalEntryId !== null).map(j => j.id)
  exact((await tx.journalEntry.deleteMany({ where: { ...entity, id: { in: reversalJournals } } })).count, reversalJournals.length)
  const originals = journals.filter(j => j.reversesJournalEntryId === null).map(j => j.id)
  exact((await tx.journalEntry.deleteMany({ where: { ...entity, id: { in: originals } } })).count, originals.length)
  const reversalMoves = moves.filter(m => m.reversesMovementId !== null).map(m => m.id)
  exact((await tx.stockMovement.deleteMany({ where: { ...scope, id: { in: reversalMoves } } })).count, reversalMoves.length)
  exact((await tx.stockMovement.deleteMany({ where: { ...scope, id: { in: moveIds } } })).count, moveIds.length - reversalMoves.length)
  exact((await tx.stockAdjustment.deleteMany({ where: { ...entity, branchId: scope.branchId, warehouseId: scope.warehouseId,
    id: { in: adjustments.map(a => a.id) } } })).count, adjustments.length)
  exact((await tx.stockCountLine.deleteMany({ where: { ...scope, id: { in: lines.map(l => l.id) } } })).count, lines.length)
  exact((await tx.stockCount.deleteMany({ where: { ...entity, branchId: scope.branchId, warehouseId: scope.warehouseId,
    id: { in: countIds } } })).count, countIds.length)
  exact((await tx.stockBalance.deleteMany({ where: { ...scope, id: { in: balances.map(b => b.id) } } })).count, balances.length)
  for (const period of periods) {
    const removed = BigInt(journals.filter(j => j.accountingPeriodId === period.id).length)
    const last = await tx.journalEntry.findFirst({ where: { ...entity, accountingPeriodId: period.id, postedAt: { not: null } },
      orderBy: [{ postedAt: 'desc' }, { id: 'desc' }], select: { id: true, postedAt: true } })
    exact((await tx.accountingPeriod.updateMany({ where: { ...entity, id: period.id, version: period.version, status: 'OPEN' },
      data: { expectedEntryCount: { decrement: removed }, postedEntryCount: { decrement: removed },
        lastJournalEntryId: last?.id ?? null, lastJournalPostedAt: last?.postedAt ?? null, updatedById: actor.userId,
        version: { increment: 1 } } })).count, 1)
  }
  for (const account of accounts) {
    const last = await tx.journalLine.findFirst({ where: { ...entity, ledgerAccountId: account.id, entry: { postedAt: { not: null } } },
      orderBy: [{ entry: { postedAt: 'desc' } }, { id: 'desc' }], select: { entry: { select: { postedAt: true } } } })
    exact((await tx.ledgerAccount.updateMany({ where: { ...entity, id: account.id, version: account.version },
      data: { lastPostedAt: last?.entry.postedAt ?? null, updatedById: actor.userId, version: { increment: 1 } } })).count, 1)
  }
  // Keep the immutable audit chain and add an explicit purge event for each count.
  for (const { stockCount: count } of lines) {
    await appendInventoryDocumentAudit(tx, actor, {
      legalEntityId: scope.legalEntityId, branchId: scope.branchId, resourceType: 'STOCK_COUNT',
      actionCode: 'STOCK_OPENING_PURGE', before: { id: count.id, version: count.version, status: count.status },
      after: { id: count.id, version: count.version + 1, status: 'DELETED' },
      fields: ['status', 'lines', 'movements', 'journals', 'balances']
    })
  }
}
