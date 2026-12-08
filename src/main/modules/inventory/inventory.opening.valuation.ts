// src/main/modules/inventory/inventory.opening.valuation.ts
import { createHash } from 'node:crypto'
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
const fail = (reason: string): never => { throw new OperationFault('CONFLICT', reason) }
const setupKey = 'METABASE:PURCHASE_ACCOUNTING_V1'
const equityKey = 'METABASE:OPENING_ACCOUNTING_V1'
const digest = (values: readonly unknown[]) => createHash('sha256').update(JSON.stringify(values, (_, value) =>
  typeof value === 'bigint' ? value.toString() : value)).digest('hex')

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

export async function openingCost(tx: Tx, scope: Scope, unitCostMinor: bigint, currencyCode: string,
  quantity: bigint, scale: number) {
  const settings = await tx.legalEntitySettings.findFirst({ where: { tenantId: scope.tenantId, legalEntityId: scope.legalEntityId } })
  if (!settings || settings.functionalCurrencyCode !== currencyCode || !['AFN','USD'].includes(currencyCode) ||
    settings.inventoryValuationMethod !== 'WEIGHTED_AVERAGE' || settings.moneyRoundingMode !== 'HALF_UP' ||
    !await tx.currency.findFirst({ where: { code: currencyCode, status: 'ACTIVE', minorUnits: 2 }, select: { id: true } }))
    return fail('OPENING_CURRENCY_OR_VALUATION_INVALID')
  return { unitCostScaled: unitCostMinor, unitCostScale: 2,
    totalCostMinor: openingValue(unitCostMinor, quantity, scale), costCurrencyCode: currencyCode,
    valuationMethodSnapshot: 'WEIGHTED_AVERAGE' as const }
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
  const accounts: LedgerAccount[] = []
  for (const spec of definitions) {
    let account = existing.find(row => row.code === spec.code)
    if (!account && setup && (empty || (spec.code === 'OPN-EQUITY' && existing.some(row => row.code === 'PUR-INV' && row.sourceKey === setupKey)))) {
      account = await tx.ledgerAccount.create({ data: { ...entity, ...fields, ...spec, normalizedName: spec.name.toLowerCase(),
        status: 'ACTIVE', activatedAt: now, currencyPolicy: 'BASE_ONLY', isPostable: true,
        allowAutomaticPosting: true, allowManualPosting: false } })
      await log('LEDGER_ACCOUNT', account.id, { code: account.code, type: account.type, status: 'ACTIVE', normalBalance: account.normalBalance })
    }
    if (!account || account.sourceKey !== spec.sourceKey || account.type !== spec.type || account.normalBalance !== spec.normalBalance ||
      account.requiresPartyAccount !== spec.requiresPartyAccount || account.status !== 'ACTIVE' || account.archivedAt || !account.isPostable ||
      !account.allowAutomaticPosting || account.allowManualPosting || account.currencyPolicy !== 'BASE_ONLY' || account.currencyCode !== null ||
      account.isCashAccount || account.isBankAccount || account.isTaxAccount || account.requiresBankReconciliation || account.version >= 2147483647)
      return fail('OPENING_ACCOUNTS_REQUIRED')
    accounts.push(account)
  }
  return { period, inventory: accounts[0], equity: accounts[2] }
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
  const hash = digest([movement.id, movement.eventId, movement.stockCountId, movement.quantityDeltaScaled, amount, currency, inventory.id, equity.id])
  const journal = await tx.journalEntry.create({ data: { ...scope, accountingPeriodId: period.id, baseCurrencyCode: currency,
    entryCode: `OPJ-${movement.id}`, type: 'OPENING', status: 'POSTED', sourceType: 'OPENING_BALANCE',
    sourceDocumentId: movement.id, sourceLineKey: movement.sourceLineKey, sourceEventId: movement.eventId,
    description: 'Opening inventory valuation', accountingDate: now, documentDate: movement.effectiveAt, effectiveAt: now,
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

export async function verifyOpeningMovementCost(tx: Tx, movement: StockMovement, currency: string, effectiveTime: number): Promise<bigint> {
  const amount = movement.totalCostMinor
  if (!amount || !movement.stockCountId || movement.sourceDocumentId !== movement.stockCountId ||
    !['OPENING','STOCK_COUNT'].includes(movement.sourceType) || movement.costCurrencyCode !== currency ||
    movement.valuationMethodSnapshot !== 'WEIGHTED_AVERAGE' || movement.unitCostScaled === null ||
    movement.unitCostScale !== 2 || movement.reasonCode !== 'OPENING_BALANCE' ||
    amount !== openingValue(movement.unitCostScaled, movement.quantityDeltaScaled, movement.quantityScale))
    return fail('OPENING_VALUATION_REQUIRED')
  const scope = { tenantId: movement.tenantId, legalEntityId: movement.legalEntityId, branchId: movement.branchId }
  const count = await tx.stockCount.findFirst({ where: { ...scope, id: movement.stockCountId, warehouseId: movement.warehouseId, type: 'OPENING', status: 'POSTED' } })
  const lines = await tx.stockCountLine.findMany({ where: { ...scope, stockCountId: movement.stockCountId, warehouseId: movement.warehouseId,
    lineKey: movement.sourceLineKey, productId: movement.productId, productVariantId: movement.productVariantId,
    unitId: movement.unitId, status: 'POSTED' }, take: 2 })
  const line = lines[0]
  if (!count || !count.postedAt || count.postedAt.getTime() > effectiveTime || lines.length !== 1 || !line || line.expectedQuantityScaled !== 0n ||
    line.countedQuantityScaled !== movement.quantityDeltaScaled || line.countedBaseQuantityScaled !== movement.baseQuantityDeltaScaled ||
    line.expectedBaseQuantityScaled !== 0n || line.varianceQuantityScaled !== movement.quantityDeltaScaled ||
    line.quantityScale !== movement.quantityScale || line.baseQuantityScale !== movement.baseQuantityScale ||
    line.openingUnitCostMinor !== movement.unitCostScaled || line.openingCostCurrencyCode !== currency)
    return fail('OPENING_SOURCE_INVALID')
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
  if (journals.length !== 1 || !journal || journal.status !== 'POSTED' || journal.type !== 'OPENING' ||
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
    journal.postingHash !== digest([movement.id, movement.eventId, movement.stockCountId, movement.quantityDeltaScaled, amount, currency, inv.ledgerAccountId, equity.ledgerAccountId]))
    return fail('OPENING_JOURNAL_INVALID')
  const events = await tx.auditEvent.findMany({ where: { ...scope, resourceType: 'JOURNAL_ENTRY', resourceId: journal.id,
    actionCode: 'OPENING_JOURNAL_POST', outcome: 'SUCCESS', isFinancialEvent: true }, take: 2 })
  const snapshot = { status: 'POSTED', movementId: movement.id, totalCostMinor: amount.toString(), currencyCode: currency, postingHash: journal.postingHash }
  const expectedHash = createHash('sha256').update(JSON.stringify(Object.fromEntries(Object.entries(snapshot).sort(([a],[b]) => a.localeCompare(b))))).digest('hex')
  if (events.length !== 1 || events[0].afterStateHash !== expectedHash || events[0].actorUserId !== journal.postedById ||
    journal.calculationHash !== journal.postingHash || journal.reversedAt || journal.reversesJournalEntryId ||
    journal.idempotencyKey !== `opening-stock:${movement.id}`) return fail('OPENING_JOURNAL_INVALID')
  const inventory = await tx.ledgerAccount.findFirst({ where: { tenantId: scope.tenantId, legalEntityId: scope.legalEntityId,
    id: inv.ledgerAccountId, code: 'PUR-INV', sourceKey: setupKey, type: 'ASSET', normalBalance: 'DEBIT' } })
  if (!inventory) return fail('OPENING_JOURNAL_INVALID')
  return amount
}
