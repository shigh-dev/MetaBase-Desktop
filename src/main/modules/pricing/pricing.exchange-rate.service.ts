// src/main/modules/pricing/pricing.exchange-rate.service.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { SetCurrencyRateRequest } from '../../../shared/contracts/pricing'
import { formatOpeningMinor, openingRateFraction, parseOpeningRate } from '../../../shared/contracts/inventory-opening-fx'
import type { OpeningCurrencyConfig } from '../../../shared/contracts/inventory-opening-fx'
import type { PricingActor } from './pricing.permissions'

type Tx = Prisma.TransactionClient
type Scope = { tenantId: string; legalEntityId: string }
const sourceKey = 'METABASE:OWNER_INVENTORY_FX_V1'
const precision = 10n ** 12n

// The input currency is the base of the pair. One of its major units buys
// "rate" major units of the legal entity's functional (quote) currency.
function decimal(numerator: bigint, denominator: bigint): string {
  if (numerator <= 0n || denominator <= 0n || (numerator * precision) % denominator !== 0n)
    throw new RpcFault('PRODUCT_OPENING_CURRENCY_INVALID')
  const rate = parseOpeningRate(formatOpeningMinor((numerator * precision) / denominator, 12))
  if (!rate) throw new RpcFault('PRODUCT_OPENING_CURRENCY_INVALID')
  return rate
}

async function currentRates(tx: Tx, scope: Scope, quoteCurrencyCode: string, currencyCode?: string) {
  const rows = await tx.exchangeRate.findMany({
    where: {
      tenantId: scope.tenantId, legalEntityId: scope.legalEntityId, sourceKey, sourceType: 'MANUAL',
      quoteCurrencyCode, status: 'APPROVED',
      ...(currencyCode ? { baseCurrencyCode: currencyCode } : {})
    },
    select: {
      id: true, baseCurrencyCode: true, rateNumerator: true, rateDenominator: true,
      approvedAt: true, effectiveFrom: true, effectiveUntil: true, revokedAt: true, supersededAt: true, version: true
    }
  })
  const now = new Date()
  const byCurrency = new Map<string, { id: string; rate: string; version: number; effectiveFrom: Date }>()
  for (const row of rows) {
    if (byCurrency.has(row.baseCurrencyCode) || !row.approvedAt || row.approvedAt > now ||
      row.effectiveFrom > now || row.effectiveUntil || row.revokedAt || row.supersededAt ||
      row.baseCurrencyCode === quoteCurrencyCode) throw new RpcFault('CONFLICT')
    byCurrency.set(row.baseCurrencyCode, {
      id: row.id, version: row.version, effectiveFrom: row.effectiveFrom,
      rate: decimal(row.rateNumerator, row.rateDenominator)
    })
  }
  return byCurrency
}

export async function readOpeningCurrencies(tx: Tx, scope: Scope): Promise<OpeningCurrencyConfig> {
  const settings = await tx.legalEntitySettings.findFirst({
    where: { tenantId: scope.tenantId, legalEntityId: scope.legalEntityId },
    select: { functionalCurrencyCode: true }
  })
  if (!settings) throw new RpcFault('PRODUCT_OPENING_CURRENCY_INVALID')
  const baseCurrencyCode = settings.functionalCurrencyCode
  const rows = await tx.currency.findMany({
    where: { status: 'ACTIVE', minorUnits: { gte: 0, lte: 6 } },
    select: { code: true, minorUnits: true }, orderBy: { code: 'asc' }
  })
  if (!rows.some(row => row.code === baseCurrencyCode)) throw new RpcFault('PRODUCT_OPENING_CURRENCY_INVALID')
  const rates = await currentRates(tx, scope, baseCurrencyCode)
  const currencies = rows.map(row => {
    const current = rates.get(row.code)
    return { ...row, rate: row.code === baseCurrencyCode ? '1' : current?.rate ?? null, rateId: current?.id ?? null }
  })
  return { baseCurrencyCode, currencies }
}

export async function requireCurrentOpeningRate(
  tx: Tx, scope: Scope, code: string, functional: string, rate: string
): Promise<void> {
  if (code === functional) {
    if (rate !== '1') throw new RpcFault('PRODUCT_OPENING_CURRENCY_INVALID')
    return
  }
  const current = (await currentRates(tx, scope, functional, code)).get(code)
  if (!current || current.rate !== rate) throw new RpcFault('PRODUCT_OPENING_CURRENCY_INVALID')
}

// Caller verifies the owner and writes the audit event in this same transaction.
export async function saveOpeningRate(tx: Tx, actor: PricingActor, request: SetCurrencyRateRequest) {
  const scope = { tenantId: actor.tenantId, legalEntityId: request.legalEntityId }
  const fraction = openingRateFraction(request.rate)
  if (!fraction || fraction.rate !== request.rate) throw new RpcFault('INVALID_PAYLOAD')
  const settings = await tx.legalEntitySettings.findFirst({ where: scope, select: { functionalCurrencyCode: true } })
  if (settings?.functionalCurrencyCode !== request.functionalCurrencyCode) throw new RpcFault('CONFLICT')
  const pair = { baseCurrencyCode: request.currencyCode, quoteCurrencyCode: request.functionalCurrencyCode }
  const active = await tx.currency.count({ where: {
    code: { in: [pair.baseCurrencyCode, pair.quoteCurrencyCode] }, status: 'ACTIVE', minorUnits: { gte: 0, lte: 6 }
  } })
  if (active !== 2) throw new RpcFault('INVALID_REQUEST')
  const current = (await currentRates(tx, scope, pair.quoteCurrencyCode, pair.baseCurrencyCode)).get(pair.baseCurrencyCode)
  if (current?.rate === request.rate) return { id: current.id, changed: false }
  if ((current?.id ?? null) !== request.previousRateId) throw new RpcFault('CONFLICT')
  const now = new Date()
  if (current) {
    if (now <= current.effectiveFrom) throw new RpcFault('BUSY')
    const result = await tx.exchangeRate.updateMany({
      where: { ...scope, ...pair, sourceKey, id: current.id, version: current.version, status: 'APPROVED', revokedAt: null },
      data: { status: 'SUPERSEDED', effectiveUntil: now, supersededAt: now, version: { increment: 1 } }
    })
    if (result.count !== 1) throw new RpcFault('CONFLICT')
  }
  const row = await tx.exchangeRate.create({
    data: {
      ...scope, ...pair, sourceKey, sourceType: 'MANUAL', status: 'APPROVED',
      rateNumerator: fraction.rateNumerator, rateDenominator: fraction.rateDenominator,
      approvedAt: now, effectiveFrom: now, approvalReference: actor.membershipId
    },
    select: { id: true }
  })
  return { id: row.id, changed: true }
}
