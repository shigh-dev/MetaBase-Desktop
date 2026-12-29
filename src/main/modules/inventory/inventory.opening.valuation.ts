// src/main/modules/inventory/inventory.opening.valuation.ts
import { calculateOpeningFx, isOpeningFx, isOpeningScale, type OpeningFx } from '../../../shared/contracts/inventory-opening-fx'
import type { ReferencePriceEvidence } from './inventory.opening.reference-cost'
import { isInventoryUuid } from '../../../shared/contracts/inventory-validation'
import { requireCurrentOpeningRate } from '../pricing/pricing.exchange-rate.service'
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import type { Prisma, StockMovement, LedgerAccount } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { OperationFault } from '../../platform/ipc/operation-fault'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS, requireAccountingDevice } from '../accounting/accounting.access'
import { audit, fiscalBoundary } from '../purchasing/purchasing.invoices.accounting-setup'
import { inspectJournalIntegrityTotals } from '../accounting/accounting.journals.integrity.logic'
import type { AuthorizedInventoryActor } from './inventory.permission-definitions'

type Tx = Prisma.TransactionClient
type Scope = { tenantId: string; legalEntityId: string; branchId: string }
const max = 9223372036854775807n
const fail = (reason: string): never => { throw new OperationFault(reason === 'OPENING_CURRENCY_OR_VALUATION_INVALID' ? 'PRODUCT_OPENING_CURRENCY_INVALID' : reason === 'OPENING_COST_INVALID' ? 'PRODUCT_OPENING_COST_INVALID' : reason === 'OPENING_PERIOD_REQUIRED' ? 'PRODUCT_OPENING_PERIOD_REQUIRED' : reason === 'OPENING_ACCOUNTS_REQUIRED' ? 'PRODUCT_OPENING_ACCOUNTS_REQUIRED' : 'CONFLICT', reason) }
const setupKey = 'METABASE:PURCHASE_ACCOUNTING_V1'
const equityKey = 'METABASE:OPENING_ACCOUNTING_V1'
const digest = (values: readonly unknown[]) => createHash('sha256').update(JSON.stringify(values, (_, value) =>
  typeof value === 'bigint' ? value.toString() : value)).digest('hex')

// Two posts for the same balance must have a strict ledger order. On clocks
// with coarse resolution, wait only for a tie, never write a future timestamp.
export async function nextOpeningTime(previous = -1): Promise<Date> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const now = Date.now()
    if (now > previous) return new Date(now)
    // A regressed clock cannot be corrected by manufacturing a future timestamp.
    if (now < previous) break
    await delay(1)
  }
  throw new RpcFault('BUSY')
}

export async function authorizeOpeningAccounting(context: RpcContext, actor: AuthorizedInventoryActor,
  legalEntityId: string, setup: boolean): Promise<void> {
  const permissions = [ACCOUNTING_PERMISSIONS.JOURNALS_VIEW, ACCOUNTING_PERMISSIONS.JOURNALS_MANAGE, ACCOUNTING_PERMISSIONS.POSTING_MANAGE,
    ...(setup ? [ACCOUNTING_PERMISSIONS.ACCOUNTS_MANAGE, ACCOUNTING_PERMISSIONS.PERIODS_MANAGE] : [])]
  for (const permission of permissions) {
    const granted = await authorizeAccounting(context, permission, legalEntityId)
    if (granted.tenantId !== actor.tenantId || granted.userId !== actor.userId ||
      granted.membershipId !== actor.membershipId || granted.deviceId !== actor.deviceId ||
      granted.sessionId !== actor.sessionId) throw new RpcFault('ACCESS_DENIED')
  }
}

export function openingValue(unitCostMinor: bigint, quantity: bigint, scale: number): bigint {
  if (unitCostMinor <= 0n || unitCostMinor > max || quantity <= 0n || quantity > max ||
    !Number.isInteger(scale) || scale < 0 || scale > 18) return fail('OPENING_COST_INVALID')
  const divisor = 10n ** BigInt(scale)
  const total = (unitCostMinor * quantity + divisor / 2n) / divisor
  if (total <= 0n || total > max) return fail('OPENING_COST_INVALID')
  return total
}

type ReferenceSnapshot = { version: 'PURCHASE_REFERENCE_V1'; fx: OpeningFx; price: ReferencePriceEvidence }
type HistorySnapshot = { version: 'STOCK_HISTORY_V1'; fx: OpeningFx; quantityBefore: string; valueBefore: string; quantityScale: number }
type AutomaticSnapshot = ReferenceSnapshot | HistorySnapshot
function snapshotPositiveInt(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= max
}
function referenceSnapshot(snapshot: string): AutomaticSnapshot | null {
  let raw: unknown
  try { raw = JSON.parse(snapshot) } catch { return fail('OPENING_SOURCE_INVALID') }
  if (isOpeningFx(raw)) return null
  if (!raw || typeof raw !== 'object' || !('version' in raw) || !('fx' in raw) || !isOpeningFx(raw.fx))
    return fail('OPENING_SOURCE_INVALID')
  if (raw.version === 'STOCK_HISTORY_V1') {
    if (!('quantityBefore' in raw) || !snapshotPositiveInt(raw.quantityBefore) ||
        !('valueBefore' in raw) || !snapshotPositiveInt(raw.valueBefore) ||
        !('quantityScale' in raw) || !isOpeningScale(raw.quantityScale) ||
        raw.fx.rate !== '1' || raw.fx.sourceScale !== raw.fx.baseScale)
      return fail('OPENING_SOURCE_INVALID')
    return { version: raw.version, fx: raw.fx, quantityBefore: raw.quantityBefore, valueBefore: raw.valueBefore, quantityScale: raw.quantityScale }
  }
  if (raw.version !== 'PURCHASE_REFERENCE_V1' || !('price' in raw) || !raw.price || typeof raw.price !== 'object')
    return fail('OPENING_SOURCE_INVALID')
  const p = raw.price
  if (!('priceListId' in p) || !isInventoryUuid(p.priceListId) || !('priceListItemId' in p) || !isInventoryUuid(p.priceListItemId) ||
      !('unitPriceScaled' in p) || typeof p.unitPriceScaled !== 'string' || !/^[1-9][0-9]{0,18}$/.test(p.unitPriceScaled) ||
      BigInt(p.unitPriceScaled) > max || !('unitPriceScale' in p) || !isOpeningScale(p.unitPriceScale))
    return fail('OPENING_SOURCE_INVALID')
  return { version: 'PURCHASE_REFERENCE_V1', fx: raw.fx, price: { priceListId: p.priceListId,
    priceListItemId: p.priceListItemId, unitPriceScaled: p.unitPriceScaled, unitPriceScale: p.unitPriceScale } }
}
export function isReferenceOpeningSnapshot(snapshot: string | null): boolean {
  return snapshot !== null && referenceSnapshot(snapshot) !== null
}

function referenceMovementCost(evidence: ReferenceSnapshot, code: string, quantity: bigint, scale: number) {
  const {fx,price} = evidence
  if (code === fx.baseCurrencyCode && (fx.rate !== '1' || fx.sourceScale !== fx.baseScale))
    return fail('OPENING_CURRENCY_OR_VALUATION_INVALID')
  const unit = BigInt(price.unitPriceScaled)
  const divisor = 10n ** BigInt(price.unitPriceScale)
  const storedMinor = (unit * 10n ** BigInt(fx.sourceScale) + divisor / 2n) / divisor
  if (storedMinor <= 0n || storedMinor > max) return fail('OPENING_COST_INVALID')
  const calculated = calculateOpeningFx(unit, quantity, scale, { ...fx, sourceScale: price.unitPriceScale })
  if (!calculated) return fail('OPENING_COST_INVALID')
  return { unitCostMinor: storedMinor, movement: { unitCostScaled: calculated.unit, unitCostScale: fx.baseScale,
    totalCostMinor: calculated.total, costCurrencyCode: fx.baseCurrencyCode, valuationMethodSnapshot: 'WEIGHTED_AVERAGE' as const } }
}
// Preserve the exact historical ratio. Rounding per unit before multiplying
// would introduce a different value for larger adjustments.
function historyMovementCost(evidence: HistorySnapshot, code: string, quantity: bigint, scale: number) {
  const { fx } = evidence
  if (code !== fx.baseCurrencyCode || fx.rate !== '1' || fx.sourceScale !== fx.baseScale ||
      scale !== evidence.quantityScale || quantity <= 0n || quantity > max) return fail('OPENING_COST_INVALID')
  const before = BigInt(evidence.quantityBefore), value = BigInt(evidence.valueBefore)
  if (before <= 0n || before > max || value <= 0n || value > max) return fail('OPENING_COST_INVALID')
  const round = (n: bigint) => (n + before / 2n) / before
  const unit = round(value * 10n ** BigInt(scale))
  const total = round(value * quantity)
  if (unit <= 0n || unit > max || total <= 0n || total > max) return fail('OPENING_COST_INVALID')
  return { unitCostMinor: unit, movement: { unitCostScaled: unit, unitCostScale: fx.baseScale, totalCostMinor: total,
    costCurrencyCode: code, valuationMethodSnapshot: 'WEIGHTED_AVERAGE' as const } }
}

export async function historyOpeningCost(tx: Tx, scope: Scope, currencyCode: string, quantityBefore: bigint,
  valueBefore: bigint, quantity: bigint, scale: number) {
  if (quantityBefore <= 0n || quantityBefore > max || valueBefore <= 0n || valueBefore > max || !isOpeningScale(scale))
    return fail('OPENING_COST_INVALID')
  const [settings, currency] = await Promise.all([
    tx.legalEntitySettings.findFirst({ where: { tenantId: scope.tenantId, legalEntityId: scope.legalEntityId } }),
    tx.currency.findFirst({ where: { code: currencyCode, status: 'ACTIVE' }, select: { minorUnits: true } })
  ])
  if (!settings || settings.functionalCurrencyCode !== currencyCode || settings.inventoryValuationMethod !== 'WEIGHTED_AVERAGE' ||
      settings.moneyRoundingMode !== 'HALF_UP' || !currency || !isOpeningScale(currency.minorUnits))
    return fail('OPENING_CURRENCY_OR_VALUATION_INVALID')
  const evidence: HistorySnapshot = { version: 'STOCK_HISTORY_V1', fx: { baseCurrencyCode: currencyCode,
    sourceScale: currency.minorUnits, baseScale: currency.minorUnits, rate: '1' },
    quantityBefore: quantityBefore.toString(), valueBefore: valueBefore.toString(), quantityScale: scale }
  return { ...historyMovementCost(evidence, currencyCode, quantity, scale), snapshot: JSON.stringify(evidence) }
}

export async function referenceOpeningCost(tx: Tx, scope: Scope, currencyCode: string, fx: OpeningFx,
  price: ReferencePriceEvidence, quantity: bigint, scale: number) {
  const evidence: ReferenceSnapshot = { version: 'PURCHASE_REFERENCE_V1', fx, price }
  const result = referenceMovementCost(evidence, currencyCode, quantity, scale)
  // Existing opening validation also checks accounting settings and the current approved rate.
  const settings = await tx.legalEntitySettings.findFirst({ where: { tenantId: scope.tenantId, legalEntityId: scope.legalEntityId } })
  if (!settings || settings.functionalCurrencyCode !== fx.baseCurrencyCode || settings.inventoryValuationMethod !== 'WEIGHTED_AVERAGE' ||
      settings.moneyRoundingMode !== 'HALF_UP') return fail('OPENING_CURRENCY_OR_VALUATION_INVALID')
  await requireCurrentOpeningRate(tx, scope, currencyCode, fx.baseCurrencyCode, fx.rate)
  return { ...result, snapshot: JSON.stringify(evidence) }
}
export function decodeOpeningFx(snapshot: string): OpeningFx {
  const reference = referenceSnapshot(snapshot)
  if (reference) return reference.fx
  let value: unknown
  try { value = JSON.parse(snapshot) } catch { return fail('OPENING_SOURCE_INVALID') }
  if (!isOpeningFx(value)) return fail('OPENING_SOURCE_INVALID')
  return value
}

function movementCost(unit: bigint, code: string, quantity: bigint, scale: number, fx: OpeningFx) {
  if (code === fx.baseCurrencyCode && (fx.rate !== '1' || fx.sourceScale !== fx.baseScale))
    return fail('OPENING_CURRENCY_OR_VALUATION_INVALID')
  const calculated = calculateOpeningFx(unit, quantity, scale, fx)
  if (!calculated) return fail('OPENING_COST_INVALID')
  return { unitCostScaled: calculated.unit, unitCostScale: fx.baseScale,
    totalCostMinor: calculated.total, costCurrencyCode: fx.baseCurrencyCode,
    valuationMethodSnapshot: 'WEIGHTED_AVERAGE' as const }
}

export async function openingCost(tx: Tx, scope: Scope, unitCostMinor: bigint, currencyCode: string,
  quantity: bigint, scale: number, requested?: OpeningFx, mode: 'current' | 'snapshot' = 'snapshot') {
  const settings = await tx.legalEntitySettings.findFirst({ where: { tenantId: scope.tenantId, legalEntityId: scope.legalEntityId } })
  if (!settings || settings.inventoryValuationMethod !== 'WEIGHTED_AVERAGE' || settings.moneyRoundingMode !== 'HALF_UP')
    return fail('OPENING_CURRENCY_OR_VALUATION_INVALID')
  const currencies = await tx.currency.findMany({ where: { code: { in: [currencyCode, settings.functionalCurrencyCode] }, status: 'ACTIVE' },
    select: { code: true, minorUnits: true } })
  const source = currencies.find(c => c.code === currencyCode)
  const base = currencies.find(c => c.code === settings.functionalCurrencyCode)
  if (!source || !base || !isOpeningScale(source.minorUnits) || !isOpeningScale(base.minorUnits))
    return fail('OPENING_CURRENCY_OR_VALUATION_INVALID')
  const fx = requested ?? (source.code === base.code && source.minorUnits === 2
    ? { baseCurrencyCode: base.code, sourceScale: 2, baseScale: 2, rate: '1' } : null)
  if (!fx || !isOpeningFx(fx) || fx.baseCurrencyCode !== base.code || fx.sourceScale !== source.minorUnits || fx.baseScale !== base.minorUnits)
    return fail('OPENING_CURRENCY_OR_VALUATION_INVALID')
  // The approval path replays the original snapshot. Only new entries read today's rate.
  if (mode === 'current') await requireCurrentOpeningRate(tx, scope, source.code, base.code, fx.rate)
  const snapshot = JSON.stringify({ baseCurrencyCode: fx.baseCurrencyCode, sourceScale: fx.sourceScale, baseScale: fx.baseScale, rate: fx.rate })
  return { movement: movementCost(unitCostMinor, currencyCode, quantity, scale, fx), snapshot: requested ? snapshot : null }
}

export function storedOpeningMovementCost(line: { openingUnitCostMinor: bigint | null; openingCostCurrencyCode: string | null; openingFxSnapshot: string | null },
  quantity: bigint, scale: number) {
  if (line.openingUnitCostMinor === null || !line.openingCostCurrencyCode) return fail('OPENING_SOURCE_INVALID')
  const reference = line.openingFxSnapshot === null ? null : referenceSnapshot(line.openingFxSnapshot)
  if (reference) {
    const result = reference.version === 'STOCK_HISTORY_V1' ? historyMovementCost(reference, line.openingCostCurrencyCode, quantity, scale) : referenceMovementCost(reference, line.openingCostCurrencyCode, quantity, scale)
    if (result.unitCostMinor !== line.openingUnitCostMinor) return fail('OPENING_SOURCE_INVALID')
    return result.movement
  }
  const fx = line.openingFxSnapshot === null
    ? { baseCurrencyCode: line.openingCostCurrencyCode, sourceScale: 2, baseScale: 2, rate: '1' }
    : decodeOpeningFx(line.openingFxSnapshot)
  return movementCost(line.openingUnitCostMinor, line.openingCostCurrencyCode, quantity, scale, fx)
}

async function prepareAccounts(tx: Tx, actor: AuthorizedInventoryActor, scope: Scope, currency: string, now: Date, setup: boolean) {
  const entity = { tenantId: scope.tenantId, legalEntityId: scope.legalEntityId }
  await requireAccountingDevice(tx, actor, scope.legalEntityId, scope.branchId)
  const settings = await tx.legalEntitySettings.findFirstOrThrow({ where: entity })
  const fields = { createdById: actor.userId, updatedById: actor.userId, originDeviceId: actor.deviceId }
  const log = (type: string, id: string, snapshot: Prisma.InputJsonObject) =>
    audit(tx, actor, scope.legalEntityId, type, id, null, snapshot, null, 1, true)
  const years = await tx.fiscalYear.findMany({ where: { ...entity, startsAt: { lte: now }, endsAt: { gt: now } }, take: 2 })
  let year = years[0]
  if (!year && setup && settings.fiscalCalendarType === 'GREGORIAN' && !await tx.fiscalYear.count({ where: entity })) {
    const zone = settings.defaultTimeZone
    const y = Number(new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', calendar: 'gregory', numberingSystem: 'latn' }).format(now))
    const startYear = fiscalBoundary(y, settings.fiscalYearStartMonth, settings.fiscalYearStartDay, zone) > now ? y - 1 : y
    year = await tx.fiscalYear.create({ data: { ...entity, code: `FY-${startYear}`, name: `FY-${startYear}`, calendarType: 'GREGORIAN', timeZone: zone,
      startsAt: fiscalBoundary(startYear, settings.fiscalYearStartMonth, settings.fiscalYearStartDay, zone),
      endsAt: fiscalBoundary(startYear + 1, settings.fiscalYearStartMonth, settings.fiscalYearStartDay, zone), status: 'OPEN', openedAt: now } })
    await log('FISCAL_YEAR', year.id, { status: 'OPEN', code: year.code, startsAt: year.startsAt.toISOString(), endsAt: year.endsAt.toISOString() })
  }
  if (!year || years.length > 1 || year.status !== 'OPEN' || !year.openedAt || year.openedAt > now || year.closedAt || year.lockedAt || year.closingStartedAt)
    return fail('OPENING_PERIOD_REQUIRED')
  const periods = await tx.accountingPeriod.findMany({ where: { ...entity, startsAt: { lte: now }, endsAt: { gt: now } }, take: 2 })
  let period = periods[0]
  if (!period && setup && !await tx.accountingPeriod.count({ where: { ...entity, startsAt: { lt: year.endsAt }, endsAt: { gt: year.startsAt } } })) {
    period = await tx.accountingPeriod.create({ data: { ...entity, ...fields, fiscalYearId: year.id, baseCurrencyCode: currency,
      periodCode: `${year.code}-01`, name: `${year.code}-01`, periodNumber: 1, type: 'REGULAR', status: 'OPEN',
      startsAt: year.startsAt, endsAt: year.endsAt, allowManualPosting: false, allowAutomaticPosting: true,
      allowBackdatedPosting: false, openedAt: now, openedById: actor.userId } })
    await log('ACCOUNTING_PERIOD', period.id, { status: 'OPEN', allowAutomaticPosting: true, currencyCode: currency })
  }
  if (!period || periods.length > 1 || period.fiscalYearId !== year.id || period.type !== 'REGULAR' ||
    period.status !== 'OPEN' || !period.allowAutomaticPosting || !period.openedAt || period.openedAt > now || !period.openedById ||
    period.closedAt || period.lockedAt || period.softClosedAt || period.baseCurrencyCode !== currency ||
    period.startsAt < year.startsAt || period.endsAt > year.endsAt || period.version >= 2147483647 ||
    period.postedEntryCount < 0n || period.expectedEntryCount < period.postedEntryCount || period.expectedEntryCount >= max)
    return fail('OPENING_PERIOD_REQUIRED')
  if (await tx.accountingPeriod.count({ where: { ...entity, id: { not: period.id }, startsAt: { lt: period.endsAt }, endsAt: { gt: period.startsAt } } }) ||
    await tx.fiscalYear.count({ where: { ...entity, id: { not: year.id }, startsAt: { lt: year.endsAt }, endsAt: { gt: year.startsAt } } }))
    return fail('OPENING_PERIOD_REQUIRED')
  const definitions = [
    { code: 'PUR-INV', name: 'Inventory assets', type: 'ASSET', normalBalance: 'DEBIT', sourceKey: setupKey, requiresPartyAccount: false },
    { code: 'PUR-AP', name: 'Trade payables', type: 'LIABILITY', normalBalance: 'CREDIT', sourceKey: setupKey, requiresPartyAccount: true },
    { code: 'OPN-EQUITY', name: 'Opening balance equity', type: 'EQUITY', normalBalance: 'CREDIT', sourceKey: equityKey, requiresPartyAccount: false }
  ] as const
  const existing = await tx.ledgerAccount.findMany({ where: { ...entity, code: { in: definitions.map(d => d.code) } } })
  const empty = !await tx.ledgerAccount.count({ where: entity }) && !await tx.journalEntry.count({ where: entity })
  // A legitimate opening of customer/supplier accounts may precede inventory.
  // Do not treat a chart containing only these system accounts as manual setup.
  const partyOnly = !empty &&
    !await tx.journalEntry.count({ where: { ...entity, sourceType: { not: 'PARTY_OPENING' } } }) &&
    !await tx.ledgerAccount.count({ where: { ...entity, NOT: { OR: [
      { code: 'SAL-AR', sourceKey: 'METABASE:SALES_ACCOUNTING_V1' },
      { code: 'PUR-AP', sourceKey: setupKey },
      { code: 'OPN-EQUITY', sourceKey: equityKey },
      { sourceKey: 'METABASE:PARTY_OPENING_FX_V1', OR: [ {code:{startsWith:'SAL-AR-'}}, {code:{startsWith:'PUR-AP-'}} ] }
    ] } } })
  const accounts: LedgerAccount[] = []
  for (const spec of definitions) {
    let account = existing.find(row => row.code === spec.code)
    if (!account && setup && (empty || partyOnly || (spec.code === 'OPN-EQUITY' && existing.some(row => row.code === 'PUR-INV' && row.sourceKey === setupKey)))) {
      account = await tx.ledgerAccount.create({ data: { ...entity, ...fields, ...spec, normalizedName: spec.name.toLowerCase(),
        status: 'ACTIVE', activatedAt: now, currencyPolicy: 'BASE_ONLY', isPostable: true,
        allowAutomaticPosting: true, allowManualPosting: false } })
      await log('LEDGER_ACCOUNT', account.id, { code: account.code, type: account.type, status: 'ACTIVE', normalBalance: account.normalBalance })
    }
    if (!account || account.sourceKey !== spec.sourceKey || account.type !== spec.type || account.normalBalance !== spec.normalBalance ||
      account.requiresPartyAccount !== spec.requiresPartyAccount || account.status !== 'ACTIVE' || account.archivedAt || !account.isPostable ||
      !account.allowAutomaticPosting || account.allowManualPosting || (account.currencyPolicy !== 'BASE_ONLY' && !(spec.code === 'PUR-AP' && account.currencyPolicy === 'MULTI_CURRENCY')) || account.currencyCode !== null ||
      account.isCashAccount || account.isBankAccount || account.isTaxAccount || account.requiresBankReconciliation || account.version >= 2147483647)
      return fail('OPENING_ACCOUNTS_REQUIRED')
    accounts.push(account)
  }
  return { period, inventory: accounts[0], equity: accounts[2] }
}

type OpeningPosition = { quantityBefore: bigint; valueBefore?: bigint; subsequent: boolean }

function isOwnerBatch(key: string | null, movement: StockMovement) {
  if (!key || movement.sourceType !== 'OPENING') return false
  const parts = key.split(':')
  return parts.length === 3 && parts[0] === 'opening-add' && isInventoryUuid(parts[1]) &&
    parts[2] === movement.productId
}

// Preserve the digest of every legacy opening. New batches additionally bind
// the request identity and the starting quantity to the journal.
function batchEvidence(key: string | null, movement: StockMovement, before: bigint | null) {
  return isOwnerBatch(key, movement) ? [key, before] : []
}

export async function postOpeningJournal(tx: Tx, actor: AuthorizedInventoryActor, movement: StockMovement, setup: boolean): Promise<void> {
  const { tenantId, legalEntityId, branchId } = movement
  const scope = { tenantId, legalEntityId, branchId }
  const entity = { tenantId, legalEntityId }
  const amount = movement.totalCostMinor, currency = movement.costCurrencyCode
  if (!amount || !currency || movement.movementType !== 'OPENING' || movement.tenantId !== actor.tenantId) return fail('OPENING_COST_INVALID')
  const now = movement.postedAt
  const count = await tx.stockCount.findFirst({ where: { ...scope, id: movement.stockCountId ?? '', warehouseId: movement.warehouseId, type: 'OPENING' } })
  if (!count || count.version !== movement.sourceAggregateVersion ||
    (setup ? count.status !== 'POSTED' || count.requiresApproval || count.postedById !== actor.userId :
      count.status !== 'APPROVED' || !count.requiresApproval || !count.approvalReference || !count.approvedById || !count.approvedAt))
    return fail('OPENING_SOURCE_INVALID')
  const { period, inventory, equity } = await prepareAccounts(tx, actor, scope, currency, now, setup)
  const line = await tx.stockCountLine.findFirst({ where: { ...scope, stockCountId: count.id, lineKey: movement.sourceLineKey } })
  if (!line) return fail('OPENING_SOURCE_INVALID')
  const automatic = line.openingFxSnapshot === null ? null : referenceSnapshot(line.openingFxSnapshot)
  if (automatic?.version === 'STOCK_HISTORY_V1' && BigInt(automatic.quantityBefore) !== line.expectedQuantityScaled) return fail('OPENING_SOURCE_INVALID')
  const expected = storedOpeningMovementCost(line, movement.quantityDeltaScaled, movement.quantityScale)
  if (expected.totalCostMinor !== amount || expected.unitCostScaled !== movement.unitCostScaled ||
    expected.unitCostScale !== movement.unitCostScale || expected.costCurrencyCode !== currency) return fail('OPENING_SOURCE_INVALID')
  const hash = digest([movement.id, movement.eventId, movement.stockCountId, movement.quantityDeltaScaled, amount, currency, inventory.id, equity.id,
    ...(line.openingFxSnapshot === null ? [] : [line.openingUnitCostMinor, line.openingCostCurrencyCode, line.openingFxSnapshot]),
    ...batchEvidence(count.idempotencyKey, movement, line.expectedQuantityScaled)])
  const journal = await tx.journalEntry.create({ data: { ...scope, accountingPeriodId: period.id, baseCurrencyCode: currency,
    entryCode: `OPJ-${movement.id}`, type: 'OPENING', status: 'POSTED', sourceType: 'OPENING_BALANCE',
    sourceDocumentId: movement.id, sourceLineKey: movement.sourceLineKey, sourceEventId: movement.eventId,
    description: isOwnerBatch(count.idempotencyKey, movement) ? 'Owner inventory contribution' : 'Opening inventory valuation',
    accountingDate: now, documentDate: movement.effectiveAt, effectiveAt: now,
    baseDebitMinor: amount, baseCreditMinor: amount, lineCount: 2, postedLineCount: 2,
    requiresApproval: count.requiresApproval, approvedById: count.approvedById, approvedAt: count.approvedAt,
    approvalReference: count.approvalReference, isSystemGenerated: true, calculationHash: hash, postingHash: hash, idempotencyKey: `opening-stock:${movement.id}`,
    postedAt: now, postedById: actor.userId, createdById: actor.userId, updatedById: actor.userId, originDeviceId: actor.deviceId } })
  const inserted = await tx.journalLine.createMany({ data: [inventory, equity].map((account, index) => ({
    ...entity, journalEntryId: journal.id, ledgerAccountId: account.id, currencyCode: currency,
    lineKey: index === 0 ? 'INVENTORY' : 'OPENING_EQUITY', lineNumber: index + 1, source: 'SYSTEM' as const,
    debitMinor: index === 0 ? amount : 0n, creditMinor: index === 0 ? 0n : amount,
    baseDebitMinor: index === 0 ? amount : 0n, baseCreditMinor: index === 0 ? 0n : amount,
    accountCodeSnapshot: account.code, accountNameSnapshot: account.name, accountTypeSnapshot: account.type,
    normalBalanceSnapshot: account.normalBalance, sourceDocumentType: 'OPENING_BALANCE' as const, sourceDocumentId: movement.id,
    isSystemGenerated: true, originDeviceId: actor.deviceId, createdById: actor.userId })) })
  if (inserted.count !== 2) return fail('OPENING_JOURNAL_CONFLICT')
  if ((await tx.accountingPeriod.updateMany({ where: { ...entity, id: period.id, version: period.version, status: 'OPEN', allowAutomaticPosting: true },
    data: { expectedEntryCount: { increment: 1n }, postedEntryCount: { increment: 1n }, lastJournalEntryId: journal.id,
      lastJournalPostedAt: now, updatedById: actor.userId, version: { increment: 1 } } })).count !== 1) return fail('OPENING_PERIOD_REQUIRED')
  for (const account of [inventory, equity]) {
    if ((await tx.ledgerAccount.updateMany({ where: { ...entity, id: account.id, version: account.version, status: 'ACTIVE', allowAutomaticPosting: true },
      data: { lastPostedAt: now, updatedById: actor.userId, version: { increment: 1 } } })).count !== 1) return fail('OPENING_ACCOUNTS_REQUIRED')
  }
  await audit(tx, actor, legalEntityId, 'JOURNAL_ENTRY', journal.id, null,
    { status: 'POSTED', movementId: movement.id, totalCostMinor: amount.toString(), currencyCode: currency, postingHash: hash },
    null, 1, true, branchId)
}

export async function verifyOpeningMovementCost(tx: Tx, movement: StockMovement, currency: string, effectiveTime: number, reversed = false, position?: OpeningPosition): Promise<bigint> {
  const amount = movement.totalCostMinor
  if (movement.movementType !== 'OPENING' || movement.reversesMovementId || !amount || !movement.stockCountId || movement.sourceDocumentId !== movement.stockCountId ||
    !['OPENING','STOCK_COUNT'].includes(movement.sourceType) || movement.costCurrencyCode !== currency ||
    movement.valuationMethodSnapshot !== 'WEIGHTED_AVERAGE' || movement.unitCostScaled === null ||
    movement.reasonCode !== 'OPENING_BALANCE')
    return fail('OPENING_VALUATION_REQUIRED')
  const scope = { tenantId: movement.tenantId, legalEntityId: movement.legalEntityId, branchId: movement.branchId }
  const count = await tx.stockCount.findFirst({ where: { ...scope, id: movement.stockCountId, warehouseId: movement.warehouseId, type: 'OPENING', status: 'POSTED' } })
  const lines = await tx.stockCountLine.findMany({ where: { ...scope, stockCountId: movement.stockCountId, warehouseId: movement.warehouseId,
    lineKey: movement.sourceLineKey, productId: movement.productId, productVariantId: movement.productVariantId,
    unitId: movement.unitId, status: 'POSTED' }, take: 2 })
  const line = lines[0]
  if (!count || !count.postedAt || count.postedAt.getTime() > effectiveTime || lines.length !== 1 || !line)
    return fail('OPENING_SOURCE_INVALID')
  const before = line.expectedQuantityScaled
  const batch = isOwnerBatch(count.idempotencyKey, movement)
  if (before === null || before < 0n || (!batch && (before !== 0n || position?.subsequent)) ||
    (position && before !== position.quantityBefore) || line.expectedBaseQuantityScaled !== before ||
    movement.quantityDeltaScaled <= 0n || movement.baseQuantityDeltaScaled !== movement.quantityDeltaScaled ||
    line.countedQuantityScaled !== before + movement.quantityDeltaScaled ||
    line.countedBaseQuantityScaled !== before + movement.baseQuantityDeltaScaled ||
    line.varianceBaseQuantityScaled !== movement.baseQuantityDeltaScaled ||
    line.varianceQuantityScaled !== movement.quantityDeltaScaled ||
    line.quantityScale !== movement.quantityScale || line.baseQuantityScale !== movement.baseQuantityScale ||
    line.openingUnitCostMinor === null || line.openingCostCurrencyCode === null)
    return fail('OPENING_SOURCE_INVALID')
  const automatic = line.openingFxSnapshot === null ? null : referenceSnapshot(line.openingFxSnapshot)
  if (automatic?.version === 'STOCK_HISTORY_V1' && (BigInt(automatic.quantityBefore) !== before ||
    (position?.valueBefore !== undefined && BigInt(automatic.valueBefore) !== position.valueBefore))) return fail('OPENING_SOURCE_INVALID')
  const expected = storedOpeningMovementCost(line, movement.quantityDeltaScaled, movement.quantityScale)
  if (expected.costCurrencyCode !== currency || expected.unitCostScale !== movement.unitCostScale ||
    expected.unitCostScaled !== movement.unitCostScaled || expected.totalCostMinor !== amount) return fail('OPENING_VALUATION_REQUIRED')
  const direct = movement.sourceType === 'OPENING'
  if (direct ? count.requiresApproval || count.version !== movement.sourceAggregateVersion || movement.stockAdjustmentId !== null ||
    movement.sourceEventId !== `opening:${count.id}:owner` :
    !count.requiresApproval || !count.approvalReference || !count.approvedById ||
    movement.sourceAggregateVersion !== count.version - 1 || !movement.stockAdjustmentId ||
    movement.sourceEventId !== `count:${count.id}:approved:${movement.sourceAggregateVersion}`)
    return fail('OPENING_SOURCE_INVALID')
  if (count.postedById !== movement.actorUserId || !line.postedAt) return fail('OPENING_SOURCE_INVALID')
  if (!direct && !await tx.stockAdjustment.findFirst({ where: { ...scope, warehouseId: movement.warehouseId,
    id: movement.stockAdjustmentId!, stockCountId: count.id, status: 'POSTED', postedById: count.postedById,
    approvalReference: { not: null } }, select: { id: true } })) return fail('OPENING_SOURCE_INVALID')
  const journals = await tx.journalEntry.findMany({ where: { ...scope, sourceType: 'OPENING_BALANCE', sourceDocumentId: movement.id }, include: { lines: true }, take: 2 })
  const journal = journals[0]
  if (journals.length !== 1 || !journal || journal.status !== (reversed ? 'REVERSED' : 'POSTED') || journal.type !== 'OPENING' ||
    journal.baseCurrencyCode !== currency || !journal.postedAt || journal.postedAt.getTime() > effectiveTime ||
    journal.sourceEventId !== movement.eventId || journal.sourceLineKey !== movement.sourceLineKey ||
    journal.requiresApproval !== count.requiresApproval || journal.approvalReference !== count.approvalReference ||
    journal.approvedById !== count.approvedById || journal.postedById !== count.postedById ||
    journal.baseDebitMinor !== amount || journal.baseCreditMinor !== amount ||
    journal.lines.length !== 2 || !inspectJournalIntegrityTotals(journal).balanced) return fail('OPENING_JOURNAL_REQUIRED')
  const inv = journal.lines.find(row => row.lineKey === 'INVENTORY')
  const equity = journal.lines.find(row => row.lineKey === 'OPENING_EQUITY')
  if (!inv || !equity || inv.ledgerAccountId === equity.ledgerAccountId || inv.accountCodeSnapshot !== 'PUR-INV' ||
    inv.accountTypeSnapshot !== 'ASSET' || inv.normalBalanceSnapshot !== 'DEBIT' || equity.normalBalanceSnapshot !== 'CREDIT' || inv.partyAccountId || equity.partyAccountId || equity.accountCodeSnapshot !== 'OPN-EQUITY' || equity.accountTypeSnapshot !== 'EQUITY' ||
    inv.debitMinor !== amount || inv.creditMinor !== 0n || equity.creditMinor !== amount || equity.debitMinor !== 0n ||
    journal.postingHash !== digest([movement.id, movement.eventId, movement.stockCountId, movement.quantityDeltaScaled, amount, currency, inv.ledgerAccountId, equity.ledgerAccountId,
      ...(line.openingFxSnapshot === null ? [] : [line.openingUnitCostMinor, line.openingCostCurrencyCode, line.openingFxSnapshot]),
      ...batchEvidence(count.idempotencyKey, movement, before)]))
    return fail('OPENING_JOURNAL_INVALID')
  const events = await tx.auditEvent.findMany({ where: { ...scope, resourceType: 'JOURNAL_ENTRY', resourceId: journal.id,
    actionCode: 'OPENING_JOURNAL_POST', outcome: 'SUCCESS', isFinancialEvent: true }, take: 2 })
  const snapshot = { status: 'POSTED', movementId: movement.id, totalCostMinor: amount.toString(), currencyCode: currency, postingHash: journal.postingHash }
  const expectedHash = createHash('sha256').update(JSON.stringify(Object.fromEntries(Object.entries(snapshot).sort(([a],[b]) => a.localeCompare(b))))).digest('hex')
  if (events.length !== 1 || events[0].afterStateHash !== expectedHash || events[0].actorUserId !== journal.postedById ||
    journal.calculationHash !== journal.postingHash || (reversed ? !journal.reversedAt || journal.reversalReasonCode !== OPENING_CORRECTION : !!journal.reversedAt) || journal.reversesJournalEntryId ||
    journal.idempotencyKey !== `opening-stock:${movement.id}`) return fail('OPENING_JOURNAL_INVALID')
  const inventory = await tx.ledgerAccount.findFirst({ where: { tenantId: scope.tenantId, legalEntityId: scope.legalEntityId,
    id: inv.ledgerAccountId, code: 'PUR-INV', sourceKey: setupKey, type: 'ASSET', normalBalance: 'DEBIT' } })
  if (!inventory) return fail('OPENING_JOURNAL_INVALID')
  return amount
}

export const OPENING_CORRECTION = 'OPENING_CORRECTION'

async function openingJournal(tx: Tx, movement: StockMovement) {
  const journal = await tx.journalEntry.findFirst({ where: {
    tenantId: movement.tenantId, legalEntityId: movement.legalEntityId, branchId: movement.branchId,
    sourceType: 'OPENING_BALANCE', sourceDocumentId: movement.id, type: 'OPENING'
  }, include: { lines: true } })
  if (!journal) return fail('OPENING_JOURNAL_REQUIRED')
  return journal
}

export async function prepareOpeningReversalJournal(tx: Tx, actor: AuthorizedInventoryActor, movement: StockMovement, now: Date) {
  const amount = await verifyOpeningMovementCost(tx, movement, movement.costCurrencyCode ?? '', now.getTime())
  const original = await openingJournal(tx, movement)
  const settings = await tx.legalEntitySettings.findFirst({ where: { tenantId: movement.tenantId, legalEntityId: movement.legalEntityId } })
  if (!settings || settings.functionalCurrencyCode !== movement.costCurrencyCode || settings.inventoryValuationMethod !== 'WEIGHTED_AVERAGE' || settings.moneyRoundingMode !== 'HALF_UP') return fail('OPENING_CURRENCY_OR_VALUATION_INVALID')
  if (await tx.journalEntry.count({ where: { tenantId: movement.tenantId, legalEntityId: movement.legalEntityId,
    id: { not: original.id }, OR: [{ stockMovementId: movement.id }, { sourceDocumentId: movement.id }] } }))
    return fail('OPENING_JOURNAL_INVALID')
  const accounts = await prepareAccounts(tx, actor, movement, movement.costCurrencyCode!, now, false)
  if (original.accountingPeriodId !== accounts.period.id || original.version >= 2147483647 ||
    original.lines.find(l => l.lineKey === 'INVENTORY')?.ledgerAccountId !== accounts.inventory.id ||
    original.lines.find(l => l.lineKey === 'OPENING_EQUITY')?.ledgerAccountId !== accounts.equity.id ||
    now <= movement.postedAt || now <= original.postedAt! ||
    await tx.journalEntry.count({ where: { tenantId: movement.tenantId, legalEntityId: movement.legalEntityId, reversesJournalEntryId: original.id } }))
    return fail('OPENING_PERIOD_REQUIRED')
  return { original, amount, ...accounts }
}

function reversalSnapshot(originalId: string, movement: StockMovement, hash: string) {
  return { status: 'POSTED', movementId: movement.id, originalJournalId: originalId,
    totalCostMinor: movement.totalCostMinor!.toString(), currencyCode: movement.costCurrencyCode!, postingHash: hash }
}

function reversalHash(originalId: string, originalHash: string, movement: StockMovement) {
  return digest([OPENING_CORRECTION, originalId, originalHash, movement.id, movement.eventId,
    movement.reversesMovementId, movement.quantityDeltaScaled, movement.totalCostMinor, movement.costCurrencyCode])
}

export async function postOpeningReversalJournal(tx: Tx, actor: AuthorizedInventoryActor, opening: StockMovement, movement: StockMovement,
  prepared: Awaited<ReturnType<typeof prepareOpeningReversalJournal>>) {
  const { original, amount, period, inventory, equity } = prepared
  const now = movement.postedAt
  const { tenantId, legalEntityId, branchId } = movement
  const entity = { tenantId, legalEntityId }
  const currency = opening.costCurrencyCode!
  const hash = reversalHash(original.id, original.postingHash!, movement)
  const journal = await tx.journalEntry.create({ data: { ...entity, branchId, accountingPeriodId: period.id,
    baseCurrencyCode: currency, entryCode: `ORJ-${movement.id}`, type: 'REVERSAL', status: 'POSTED',
    sourceType: 'OPENING_BALANCE', sourceDocumentId: movement.id, sourceLineKey: movement.sourceLineKey,
    sourceEventId: movement.eventId, reversesJournalEntryId: original.id, reversalReasonCode: OPENING_CORRECTION,
    description: 'Opening inventory correction', accountingDate: now, documentDate: now, effectiveAt: now,
    baseDebitMinor: amount, baseCreditMinor: amount, lineCount: 2, postedLineCount: 2,
    requiresApproval: false, isSystemGenerated: true, postingHash: hash, calculationHash: hash,
    idempotencyKey: `opening-reversal:${opening.id}`, postedAt: now, postedById: actor.userId,
    createdById: actor.userId, updatedById: actor.userId, originDeviceId: actor.deviceId } })
  const lines = await tx.journalLine.createMany({ data: original.lines.map(line => ({
    ...entity, journalEntryId: journal.id, ledgerAccountId: line.ledgerAccountId, currencyCode: currency,
    lineKey: line.lineKey, lineNumber: line.lineNumber, source: 'SYSTEM' as const,
    debitMinor: line.creditMinor, creditMinor: line.debitMinor,
    baseDebitMinor: line.baseCreditMinor, baseCreditMinor: line.baseDebitMinor,
    accountCodeSnapshot: line.accountCodeSnapshot, accountNameSnapshot: line.accountNameSnapshot,
    accountTypeSnapshot: line.accountTypeSnapshot, normalBalanceSnapshot: line.normalBalanceSnapshot,
    sourceDocumentType: 'OPENING_BALANCE' as const, sourceDocumentId: movement.id,
    isSystemGenerated: true, originDeviceId: actor.deviceId, createdById: actor.userId
  })) })
  if (lines.count !== 2 ||
    (await tx.journalEntry.updateMany({ where: { ...entity, id: original.id, status: 'POSTED', version: original.version },
      data: { status: 'REVERSED', reversedAt: now, reversedById: actor.userId, reversalReasonCode: OPENING_CORRECTION,
        updatedById: actor.userId, version: { increment: 1 } } })).count !== 1 ||
    (await tx.accountingPeriod.updateMany({ where: { ...entity, id: period.id, status: 'OPEN', version: period.version },
      data: { expectedEntryCount: { increment: 1n }, postedEntryCount: { increment: 1n }, lastJournalEntryId: journal.id,
        lastJournalPostedAt: now, updatedById: actor.userId, version: { increment: 1 } } })).count !== 1)
    return fail('OPENING_JOURNAL_CONFLICT')
  for (const account of [inventory, equity]) {
    if ((await tx.ledgerAccount.updateMany({ where: { ...entity, id: account.id, version: account.version, status: 'ACTIVE' },
      data: { lastPostedAt: now, updatedById: actor.userId, version: { increment: 1 } } })).count !== 1)
      return fail('OPENING_ACCOUNTS_REQUIRED')
  }
  await audit(tx, actor, legalEntityId, 'JOURNAL_ENTRY', journal.id, null, reversalSnapshot(original.id, movement, hash), null, 1, true, branchId)
  return journal.id
}

export async function verifyOpeningReversalCost(tx: Tx, opening: StockMovement, reversal: StockMovement,
  currency: string, effectiveTime: number, position?: OpeningPosition): Promise<bigint> {
  const amount = await verifyOpeningMovementCost(tx, opening, currency, effectiveTime, true, position)
  if (reversal.movementType !== 'REVERSAL' || reversal.sourceType !== 'OTHER' ||
    reversal.reasonCode !== OPENING_CORRECTION || reversal.reversalReasonCode !== OPENING_CORRECTION ||
    reversal.reversesMovementId !== opening.id || reversal.sourceDocumentId !== opening.id ||
    reversal.sourceEventId !== `opening-reversal:${opening.id}` || reversal.sourceLineKey !== opening.sourceLineKey ||
    reversal.tenantId !== opening.tenantId || reversal.legalEntityId !== opening.legalEntityId ||
    reversal.branchId !== opening.branchId || reversal.warehouseId !== opening.warehouseId ||
    reversal.productId !== opening.productId || reversal.productVariantId !== opening.productVariantId ||
    reversal.unitId !== opening.unitId || reversal.quantityScale !== opening.quantityScale ||
    reversal.baseQuantityScale !== opening.baseQuantityScale || reversal.quantityDeltaScaled !== -opening.quantityDeltaScaled ||
    reversal.baseQuantityDeltaScaled !== -opening.baseQuantityDeltaScaled || reversal.totalCostMinor !== amount ||
    reversal.unitCostScaled !== opening.unitCostScaled || reversal.unitCostScale !== opening.unitCostScale ||
    reversal.costCurrencyCode !== currency || reversal.valuationMethodSnapshot !== opening.valuationMethodSnapshot ||
    reversal.postedAt <= opening.postedAt || reversal.postedAt.getTime() > effectiveTime ||
    reversal.storageLocationId || reversal.storageBinId || reversal.lotId || reversal.serialNumberId ||
    reversal.conversionNumerator !== 1n || reversal.conversionDenominator !== 1n ||
    reversal.occurredAt.getTime() !== reversal.postedAt.getTime() || reversal.effectiveAt.getTime() !== reversal.postedAt.getTime() ||
    reversal.stockCountId || reversal.stockAdjustmentId || reversal.stockTransferId || reversal.salesInvoiceId || reversal.salesReturnId ||
    reversal.purchaseInvoiceId || reversal.purchaseReturnId || reversal.goodsReceiptId ||
    !reversal.actorUserId || await tx.stockMovement.count({ where: { tenantId: opening.tenantId, reversesMovementId: opening.id } }) !== 1)
    return fail('OPENING_SOURCE_INVALID')
  const original = await openingJournal(tx, opening)
  const scope = { tenantId: opening.tenantId, legalEntityId: opening.legalEntityId, branchId: opening.branchId }
  const journals = await tx.journalEntry.findMany({ where: { ...scope, sourceType: 'OPENING_BALANCE', sourceDocumentId: reversal.id },
    include: { lines: true }, take: 2 })
  const journal = journals[0]
  const hash = reversalHash(original.id, original.postingHash!, reversal)
  if (journals.length !== 1 || !journal || journal.type !== 'REVERSAL' || journal.status !== 'POSTED' ||
    journal.reversesJournalEntryId !== original.id || journal.reversalReasonCode !== OPENING_CORRECTION ||
    original.reversedAt?.getTime() !== reversal.postedAt.getTime() || original.reversedById !== reversal.actorUserId ||
    journal.accountingPeriodId !== original.accountingPeriodId || journal.sourceEventId !== reversal.eventId ||
    journal.sourceLineKey !== reversal.sourceLineKey || journal.postedById !== reversal.actorUserId ||
    journal.postedAt?.getTime() !== reversal.postedAt.getTime() || journal.accountingDate.getTime() !== reversal.postedAt.getTime() ||
    journal.baseCurrencyCode !== currency || journal.baseDebitMinor !== amount || journal.baseCreditMinor !== amount ||
    journal.idempotencyKey !== `opening-reversal:${opening.id}` || journal.calculationHash !== hash || journal.postingHash !== hash ||
    !inspectJournalIntegrityTotals(journal).balanced || journal.lines.length !== 2 ||
    original.lines.some(line => !journal.lines.some(other => other.lineKey === line.lineKey &&
      other.ledgerAccountId === line.ledgerAccountId && other.debitMinor === line.creditMinor &&
      other.creditMinor === line.debitMinor && other.accountTypeSnapshot === line.accountTypeSnapshot &&
      other.accountCodeSnapshot === line.accountCodeSnapshot && other.normalBalanceSnapshot === line.normalBalanceSnapshot &&
      !other.partyAccountId)))
    return fail('OPENING_JOURNAL_INVALID')
  const snapshot = reversalSnapshot(original.id, reversal, hash)
  const expectedHash = createHash('sha256').update(JSON.stringify(Object.fromEntries(Object.entries(snapshot).sort(([a],[b]) => a.localeCompare(b))))).digest('hex')
  const events = await tx.auditEvent.findMany({ where: { ...scope, resourceType: 'JOURNAL_ENTRY', resourceId: journal.id,
    actionCode: 'OPENING_JOURNAL_POST', outcome: 'SUCCESS', isFinancialEvent: true }, take: 2 })
  if (events.length !== 1 || events[0].afterStateHash !== expectedHash || events[0].actorUserId !== journal.postedById)
    return fail('OPENING_JOURNAL_INVALID')
  return amount
}

// Owner stock correction is an expense, not a negative opening or a sale.
const reductionAccountKey = 'METABASE:INVENTORY_CORRECTION_V1'
const reductionCode = 'INV-LOSS'
export async function postOwnerReductionJournal(tx: Tx, actor: AuthorizedInventoryActor, movement: StockMovement): Promise<void> {
  const amount = movement.totalCostMinor, currency = movement.costCurrencyCode
  if (movement.tenantId !== actor.tenantId || movement.movementType !== 'COUNT_LOSS' ||
      amount === null || amount < 0n || !currency || !movement.stockAdjustmentId || movement.quantityDeltaScaled >= 0n) conflictReduction()
  // A rounded zero-value issue changes quantities but requires no zero-value journal.
  if (amount === 0n) return
  const scope = { tenantId: movement.tenantId, legalEntityId: movement.legalEntityId, branchId: movement.branchId }
  const entity = { tenantId: scope.tenantId, legalEntityId: scope.legalEntityId }
  const now = movement.postedAt
  const { period, inventory } = await prepareAccounts(tx, actor, scope, currency, now, true)
  let loss = await tx.ledgerAccount.findFirst({ where: { ...entity, code: reductionCode } })
  if (!loss) {
    loss = await tx.ledgerAccount.create({ data: { ...entity, code: reductionCode, name: 'Inventory correction loss',
      normalizedName: 'inventory correction loss', type: 'EXPENSE', normalBalance: 'DEBIT', sourceKey: reductionAccountKey,
      status: 'ACTIVE', activatedAt: now, currencyPolicy: 'BASE_ONLY', isPostable: true,
      allowAutomaticPosting: true, allowManualPosting: false, createdById: actor.userId, updatedById: actor.userId, originDeviceId: actor.deviceId } })
    await audit(tx, actor, scope.legalEntityId, 'LEDGER_ACCOUNT', loss.id, null,
      { code: loss.code, type: loss.type, status: loss.status, normalBalance: loss.normalBalance }, null, 1, true, scope.branchId)
  }
  if (loss.sourceKey !== reductionAccountKey || loss.type !== 'EXPENSE' || loss.normalBalance !== 'DEBIT' ||
      loss.status !== 'ACTIVE' || loss.archivedAt || !loss.isPostable || !loss.allowAutomaticPosting || loss.allowManualPosting ||
      loss.currencyPolicy !== 'BASE_ONLY' || loss.currencyCode !== null || loss.requiresPartyAccount ||
      loss.isCashAccount || loss.isBankAccount || loss.isTaxAccount || loss.requiresBankReconciliation ||
      loss.version >= 2147483647) conflictReduction()
  const hash = digest([movement.id, movement.eventId, movement.stockAdjustmentId, movement.quantityDeltaScaled, amount, currency, loss.id, inventory.id])
  const journal = await tx.journalEntry.create({ data: { ...scope, accountingPeriodId: period.id, baseCurrencyCode: currency,
    entryCode: `IRJ-${movement.id}`, type: 'ADJUSTMENT', status: 'POSTED', sourceType: 'STOCK_ADJUSTMENT',
    sourceDocumentId: movement.stockAdjustmentId, sourceLineKey: movement.sourceLineKey, sourceEventId: movement.eventId,
    description: 'Owner inventory reduction', accountingDate: now, documentDate: movement.effectiveAt, effectiveAt: now,
    baseDebitMinor: amount, baseCreditMinor: amount, lineCount: 2, postedLineCount: 2, requiresApproval: false,
    isSystemGenerated: true, calculationHash: hash, postingHash: hash, idempotencyKey: `owner-reduction:${movement.id}`,
    postedAt: now, postedById: actor.userId, createdById: actor.userId, updatedById: actor.userId, originDeviceId: actor.deviceId } })
  const inserted = await tx.journalLine.createMany({ data: [loss, inventory].map((account, index) => ({
    ...entity, journalEntryId: journal.id, ledgerAccountId: account.id, currencyCode: currency,
    lineKey: index === 0 ? 'INVENTORY_LOSS' : 'INVENTORY', lineNumber: index + 1, source: 'SYSTEM' as const,
    debitMinor: index === 0 ? amount : 0n, creditMinor: index === 0 ? 0n : amount,
    baseDebitMinor: index === 0 ? amount : 0n, baseCreditMinor: index === 0 ? 0n : amount,
    accountCodeSnapshot: account.code, accountNameSnapshot: account.name, accountTypeSnapshot: account.type,
    normalBalanceSnapshot: account.normalBalance, sourceDocumentType: 'STOCK_ADJUSTMENT' as const, sourceDocumentId: movement.stockAdjustmentId,
    isSystemGenerated: true, originDeviceId: actor.deviceId, createdById: actor.userId })) })
  if (inserted.count !== 2) conflictReduction()
  if ((await tx.accountingPeriod.updateMany({ where: { ...entity, id: period.id, version: period.version, status: 'OPEN', allowAutomaticPosting: true },
    data: { expectedEntryCount: { increment: 1n }, postedEntryCount: { increment: 1n }, lastJournalEntryId: journal.id,
      lastJournalPostedAt: now, updatedById: actor.userId, version: { increment: 1 } } })).count !== 1) conflictReduction()
  for (const account of [loss, inventory]) {
    if ((await tx.ledgerAccount.updateMany({ where: { ...entity, id: account.id, version: account.version, status: 'ACTIVE', allowAutomaticPosting: true },
      data: { lastPostedAt: now, updatedById: actor.userId, version: { increment: 1 } } })).count !== 1) conflictReduction()
  }
  await audit(tx, actor, scope.legalEntityId, 'JOURNAL_ENTRY', journal.id, null,
    { status: 'POSTED', movementId: movement.id, totalCostMinor: amount.toString(), currencyCode: currency, postingHash: hash },
    null, 1, true, scope.branchId)
}
function conflictReduction(): never { throw new RpcFault('CONFLICT') }

export async function verifyOwnerReduction(tx: Tx, movement: StockMovement, currency: string, amount: bigint, expectedBefore: bigint): Promise<void> {
  const scope = { tenantId: movement.tenantId, legalEntityId: movement.legalEntityId, branchId: movement.branchId }
  if (movement.totalCostMinor !== amount || movement.costCurrencyCode !== currency ||
      movement.valuationMethodSnapshot !== 'WEIGHTED_AVERAGE' || !movement.stockAdjustmentId || !movement.stockCountId ||
      movement.stockCountId !== movement.sourceDocumentId || movement.quantityDeltaScaled >= 0n) conflictReduction()
  const count = await tx.stockCount.findFirst({ where: { ...scope, id: movement.stockCountId, warehouseId: movement.warehouseId,
    type: 'CYCLE', status: 'POSTED', idempotencyKey: { startsWith: 'owner-reduce:' } } })
  const line = await tx.stockCountLine.findFirst({ where: { ...scope, stockCountId: movement.stockCountId,
    warehouseId: movement.warehouseId, lineKey: movement.sourceLineKey, status: 'POSTED', productId: movement.productId,
    productVariantId: movement.productVariantId, unitId: movement.unitId, varianceQuantityScaled: movement.quantityDeltaScaled,
    quantityScale: movement.quantityScale } })
  const adjustment = await tx.stockAdjustment.findFirst({ where: { ...scope, warehouseId: movement.warehouseId,
    id: movement.stockAdjustmentId, stockCountId: movement.stockCountId, status: 'POSTED', reason: 'COUNT_VARIANCE' } })
  if (!count || !line || !adjustment || line.countedQuantityScaled === null || line.expectedQuantityScaled === null ||
      line.expectedQuantityScaled !== expectedBefore || line.expectedQuantityScaled + movement.quantityDeltaScaled !== line.countedQuantityScaled) conflictReduction()
  const entries = await tx.journalEntry.findMany({ where: { ...scope, sourceType: 'STOCK_ADJUSTMENT', sourceDocumentId: movement.stockAdjustmentId },
    include: { lines: true }, take: 2 })
  if (amount === 0n) { if (entries.length) conflictReduction(); return }
  const journal = entries[0]
  const loss = journal?.lines.find(row => row.lineKey === 'INVENTORY_LOSS')
  const inventory = journal?.lines.find(row => row.lineKey === 'INVENTORY')
  if (entries.length !== 1 || !journal || !loss || !inventory || journal.lines.length !== 2 ||
      journal.status !== 'POSTED' || journal.type !== 'ADJUSTMENT' || journal.sourceEventId !== movement.eventId ||
      journal.baseCurrencyCode !== currency || journal.baseDebitMinor !== amount || journal.baseCreditMinor !== amount ||
      loss.accountCodeSnapshot !== reductionCode || inventory.accountCodeSnapshot !== 'PUR-INV' ||
      loss.currencyCode !== currency || inventory.currencyCode !== currency ||
      loss.debitMinor !== amount || loss.creditMinor !== 0n || inventory.debitMinor !== 0n || inventory.creditMinor !== amount ||
      loss.baseDebitMinor !== amount || loss.baseCreditMinor !== 0n || inventory.baseDebitMinor !== 0n || inventory.baseCreditMinor !== amount)
    conflictReduction()
  const hash = digest([movement.id, movement.eventId, movement.stockAdjustmentId, movement.quantityDeltaScaled, amount, currency, loss.ledgerAccountId, inventory.ledgerAccountId])
  if (journal.calculationHash !== hash || journal.postingHash !== hash) conflictReduction()
}
