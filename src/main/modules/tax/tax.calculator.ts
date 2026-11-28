// src/main/modules/tax/tax.calculator.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'

import { isTaxCalculateRequest } from '../../../shared/contracts/tax'

import type {
  TaxCalculateRequest,
  TaxCalculateResult,
  TaxCalculationLine,
  TaxMechanism,
  TaxExemptionType
} from '../../../shared/contracts/tax'

import { divideRounded, MoneyCalculationError } from '../../platform/money/rounding'

import { assertSqliteInt64 } from '../../platform/money/money'
import { TAX_PERMISSIONS, authorizeTaxOperation } from './tax.permissions'
import { validPriceQuantity } from '../../../shared/contracts/price-selection'
import { isMatchingTaxPreview } from '../../../shared/contracts/tax-preview'
import { isCurrencyMinorUnits } from '../../../shared/contracts/money'

type Tx = Prisma.TransactionClient

function fail(): never {
  throw new RpcFault('INVALID_REQUEST')
}

const MAX_ABS = 9_223_372_036_854_775_807n

function within(value: bigint): bigint {
  if (value < 0n || value > MAX_ABS) fail()
  return assertSqliteInt64(value)
}

function locationMatches(actual: string | null, requested: string | null): boolean {
  return actual === null || (requested !== null && actual === requested)
}

function specificity(row: {
  legalEntityId: string | null
  productId: string | null
  regionCode: string | null
  cityCode: string | null
  jurisdictionCode: string | null
}): number {
  return (
    Number(row.legalEntityId !== null) +
    2 * Number(row.productId !== null) +
    Number(row.regionCode !== null) +
    Number(row.cityCode !== null) +
    2 * Number(row.jurisdictionCode !== null)
  )
}

function zero(input: TaxCalculateRequest, minor: number): TaxCalculateResult {
  return {
    status: 'NO_APPLICABLE_RULE',
    currencyCode: input.currencyCode,
    currencyMinorUnits: minor,
    inputAmountMinor: input.amountMinor,
    netAmountMinor: input.amountMinor,
    totalTaxMinor: '0',
    totalWithholdingMinor: '0',
    payableAmountMinor: input.amountMinor,
    at: input.at,
    lines: [],
    previewOnly: true
  }
}

type TaxableRate = {
  id: string
  rateKey: string
  calculation: 'PERCENTAGE' | 'FIXED_PER_UNIT'
  taxableBase: 'NET_AMOUNT' | 'GROSS_AMOUNT' | 'QUANTITY'
  rateNumerator: bigint | null
  rateDenominator: bigint | null
  fixedAmountMinor: bigint | null
  fixedCurrencyCode: string | null
  fixedQuantityScale: number | null
  roundingMode: import('../../../shared/contracts/money').MoneyRoundingMode
  roundPerLine: boolean
  minimumTaxableBaseMinor: bigint | null
  maximumTaxableBaseMinor: bigint | null
}

function reliefType(
  exemption: {
    exemptionType: TaxExemptionType
    exemptPercentageBasisPoints: number | null
  } | null
): number {
  if (!exemption) return 0

  if (exemption.exemptionType === 'FULL' || exemption.exemptionType === 'ZERO_RATED') return 10_000

  if (
    exemption.exemptPercentageBasisPoints === null ||
    exemption.exemptPercentageBasisPoints < 1 ||
    exemption.exemptPercentageBasisPoints > 9_999
  )
    fail()

  return exemption.exemptPercentageBasisPoints
}

export async function calculateTaxInTransaction(
  tx: Tx,
  tenantId: string,
  input: TaxCalculateRequest,
  pricedUnitId?: string
): Promise<TaxCalculateResult> {
  if (!isTaxCalculateRequest(input)) {
    throw new RpcFault('INVALID_PAYLOAD')
  }

  const at = new Date(input.at)

  const product = await tx.product.findFirst({
    where: {
      tenantId,
      id: input.productId,
      status: 'ACTIVE',
      archivedAt: null
    },
    select: {
      id: true,
      taxCategoryId: true,
      baseUnitId: true,
      isSellable: true,
      isPurchasable: true,
      allowFractionalQuantity: true
    }
  })

  const purchase = input.transactionType === 'PURCHASE'

  if (!product || (purchase ? !product.isPurchasable : !product.isSellable)) fail()

  const unitId = pricedUnitId ?? product.baseUnitId

  if (!unitId) fail()

  if (pricedUnitId === undefined) {
    const assignments = await tx.productUnit.findMany({
      where: {
        tenantId,
        productId: product.id,
        unitId,
        productVariantId: null,
        isBaseUnit: true,
        status: 'ACTIVE',
        archivedAt: null,
        unit: {
          status: 'ACTIVE',
          archivedAt: null,
          OR: [{ tenantId }, { tenantId: null }]
        }
      },
      include: {
        unit: {
          select: {
            quantityScale: true,
            allowsFractionalQuantity: true
          }
        }
      }
    })

    if (
      assignments.length !== 1 ||
      assignments[0].unit.quantityScale !== input.quantityScale ||
      !validPriceQuantity(
        assignments,
        null,
        purchase,
        BigInt(input.quantityScaled),
        input.quantityScale,
        product.allowFractionalQuantity && assignments[0].unit.allowsFractionalQuantity
      )
    )
      fail()
  }

  const currency = await tx.currency.findUnique({
    where: {
      code: input.currencyCode
    },
    select: {
      status: true,
      minorUnits: true
    }
  })

  if (!currency || currency.status !== 'ACTIVE' || !isCurrencyMinorUnits(currency.minorUnits))
    fail()

  if (
    input.legalEntityId &&
    !(await tx.legalEntity.findFirst({
      where: {
        tenantId,
        id: input.legalEntityId,
        status: 'ACTIVE',
        archivedAt: null
      },
      select: { id: true }
    }))
  )
    fail()

  if (
    input.partyId &&
    !(await tx.party.findFirst({
      where: {
        tenantId,
        id: input.partyId,
        status: 'ACTIVE',
        archivedAt: null
      },
      select: { id: true }
    }))
  )
    fail()

  if (!product.taxCategoryId) {
    return zero(input, currency.minorUnits)
  }

  const category = await tx.taxCategory.findFirst({
    where: {
      tenantId,
      id: product.taxCategoryId,
      status: 'ACTIVE'
    },
    select: { id: true }
  })

  if (!category) fail()

  const rows = await tx.taxRule.findMany({
    where: {
      tenantId,
      taxCategoryId: category.id,
      status: 'ACTIVE',
      countryCode: input.countryCode,
      transactionType: {
        in: [input.transactionType, 'BOTH']
      },
      OR: [
        { legalEntityId: null },
        ...(input.legalEntityId ? [{ legalEntityId: input.legalEntityId }] : [])
      ],
      effectiveFrom: { lte: at },
      AND: [
        {
          OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: at } }]
        }
      ]
    },
    include: {
      rates: {
        where: {
          status: 'ACTIVE',
          effectiveFrom: { lte: at },
          OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: at } }]
        }
      }
    }
  })

  const matching = rows.filter(
    (r) =>
      (r.productId === null || r.productId === product.id) &&
      locationMatches(r.regionCode, input.regionCode) &&
      locationMatches(r.cityCode, input.cityCode) &&
      locationMatches(r.jurisdictionCode, input.jurisdictionCode) &&
      (input.movement === 'DOMESTIC'
        ? r.appliesToDomestic
        : input.movement === 'IMPORT'
          ? r.appliesToImport
          : r.appliesToExport)
  )

  const byMechanism = new Map<TaxMechanism, typeof matching>()

  const compound = matching.filter((r) => r.isCompound)

  for (const row of matching.filter((r) => !r.isCompound)) {
    const options = byMechanism.get(row.mechanism) ?? []
    options.push(row)
    byMechanism.set(row.mechanism, options)
  }

  const selected = [...compound]

  for (const options of byMechanism.values()) {
    options.sort((a, b) => specificity(b) - specificity(a) || b.priority - a.priority)

    if (
      options.length > 1 &&
      specificity(options[0]) === specificity(options[1]) &&
      options[0].priority === options[1].priority
    )
      fail()

    selected.push(options[0])
  }

  selected.sort(
    (a, b) =>
      a.compoundSequence - b.compoundSequence ||
      b.priority - a.priority ||
      a.code.localeCompare(b.code)
  )

  if (!selected.length) {
    return zero(input, currency.minorUnits)
  }

  if (selected.some((r) => r.requiresTaxIdentification)) {
    fail()
  }

  const included = selected.map((r) =>
    r.inclusionMode === 'INHERIT_PRICE' ? input.priceTaxIncluded : r.inclusionMode === 'INCLUSIVE'
  )

  if (included.some((value) => value !== input.priceTaxIncluded)) {
    fail()
  }

  const inclusive = input.priceTaxIncluded
  const inputMinor = BigInt(input.amountMinor)
  const quantity = BigInt(input.quantityScaled)

  const exemptions = await tx.taxExemption.findMany({
    where: {
      tenantId,
      status: 'ACTIVE',
      effectiveFrom: { lte: at },
      AND: [
        {
          OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: at } }]
        }
      ]
    }
  })

  const activeExemption = (rule: (typeof selected)[number]) => {
    const candidates = exemptions
      .filter((e) => {
        if (
          (e.taxRuleId && e.taxRuleId !== rule.id) ||
          (e.taxCategoryId && e.taxCategoryId !== category.id) ||
          (e.legalEntityId && e.legalEntityId !== input.legalEntityId) ||
          (e.countryCode && e.countryCode !== input.countryCode) ||
          !locationMatches(e.regionCode, input.regionCode) ||
          !locationMatches(e.jurisdictionCode, input.jurisdictionCode) ||
          (e.certificateIssuedAt && e.certificateIssuedAt > at) ||
          (e.certificateExpiresAt && e.certificateExpiresAt <= at) ||
          ((e.requiresCertificate || rule.requiresExemptionCertificate) && !e.certificateNumber)
        )
          return false

        switch (e.targetType) {
          case 'PARTY':
            return input.partyId !== null && e.partyId === input.partyId

          case 'PRODUCT':
            return e.productId === product.id

          case 'CATEGORY':
            return e.taxCategoryId === category.id

          case 'PARTY_PRODUCT':
            return (
              input.partyId !== null && e.partyId === input.partyId && e.productId === product.id
            )

          case 'PARTY_CATEGORY':
            return (
              input.partyId !== null &&
              e.partyId === input.partyId &&
              e.taxCategoryId === category.id
            )
        }
      })
      .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))

    if (candidates.length > 1 && candidates[0].priority === candidates[1].priority) fail()

    return candidates[0] ?? null
  }

  const lines: TaxCalculationLine[] = []

  let net = inputMinor
  let added = 0n
  let withholding = 0n

  const taxableComponents = selected.flatMap((rule) => {
    const exemption = activeExemption(rule)
    const bp = reliefType(exemption)

    if (rule.treatment !== 'TAXABLE') {
      lines.push({
        taxRuleId: rule.id,
        taxRuleCode: rule.code,
        taxRateId: null,
        rateKey: null,
        mechanism: rule.mechanism,
        treatment: rule.treatment,
        taxableBaseMinor: '0',
        taxBeforeExemptionMinor: '0',
        exemptionId: exemption?.id ?? null,
        exemptPercentageBasisPoints: bp,
        taxMinor: '0',
        inclusionMode: inclusive ? 'INCLUSIVE' : 'EXCLUSIVE'
      })

      return []
    }

    if (!rule.rates.length) fail()

    const keys = new Set<string>()

    const rates: TaxableRate[] = rule.rates.map((rate) => {
      if (keys.has(rate.rateKey)) fail()
      keys.add(rate.rateKey)
      if (!rate.roundPerLine) fail()
      return rate
    })

    return rates.map((rate) => ({
      rule,
      rate,
      exemption,
      bp
    }))
  })

  if (inclusive) {
    if (
      taxableComponents.length > 1 ||
      selected.some((r) => r.isCompound) ||
      taxableComponents.some((x) => x.rule.mechanism === 'WITHHOLDING')
    )
      fail()

    if (taxableComponents.length === 1) {
      const { rule, rate, exemption, bp } = taxableComponents[0]

      if (
        rate.calculation !== 'PERCENTAGE' ||
        rate.taxableBase !== 'NET_AMOUNT' ||
        rate.minimumTaxableBaseMinor !== null ||
        rate.maximumTaxableBaseMinor !== null ||
        rate.rateNumerator === null ||
        rate.rateDenominator === null ||
        rate.rateDenominator <= 0n ||
        rate.rateNumerator < 0n
      )
        fail()

      const effectiveNumerator = rate.rateNumerator * BigInt(10_000 - bp)

      const effectiveDenominator = rate.rateDenominator * 10_000n

      const tax = within(
        divideRounded(
          inputMinor * effectiveNumerator,
          effectiveDenominator + effectiveNumerator,
          rate.roundingMode
        )
      )

      const grossTax = within(
        divideRounded(
          inputMinor * rate.rateNumerator,
          rate.rateDenominator + rate.rateNumerator,
          rate.roundingMode
        )
      )

      net = inputMinor - tax

      lines.push({
        taxRuleId: rule.id,
        taxRuleCode: rule.code,
        taxRateId: rate.id,
        rateKey: rate.rateKey,
        mechanism: rule.mechanism,
        treatment: rule.treatment,
        taxableBaseMinor: net.toString(),
        taxBeforeExemptionMinor: grossTax.toString(),
        exemptionId: exemption?.id ?? null,
        exemptPercentageBasisPoints: bp,
        taxMinor: tax.toString(),
        inclusionMode: 'INCLUSIVE'
      })
    }
  } else {
    for (const { rule, rate, exemption, bp } of taxableComponents) {
      const base = within(rate.taxableBase === 'GROSS_AMOUNT' ? inputMinor + added : inputMinor)

      let taxBefore = 0n

      if (rate.calculation === 'PERCENTAGE') {
        if (
          rate.rateNumerator === null ||
          rate.rateDenominator === null ||
          rate.rateDenominator <= 0n ||
          rate.rateNumerator < 0n ||
          rate.taxableBase === 'QUANTITY'
        )
          fail()

        if (rate.taxableBase === 'GROSS_AMOUNT' && !rule.isCompound) fail()

        taxBefore = within(
          divideRounded(base * rate.rateNumerator, rate.rateDenominator, rate.roundingMode)
        )
      } else {
        if (
          rate.taxableBase !== 'QUANTITY' ||
          !product.baseUnitId ||
          unitId !== product.baseUnitId ||
          rate.fixedAmountMinor === null ||
          rate.fixedAmountMinor < 0n ||
          rate.fixedCurrencyCode !== input.currencyCode ||
          rate.fixedQuantityScale !== input.quantityScale
        )
          fail()

        taxBefore = within(
          divideRounded(
            rate.fixedAmountMinor * quantity,
            10n ** BigInt(input.quantityScale),
            rate.roundingMode
          )
        )
      }

      if (
        (rate.minimumTaxableBaseMinor !== null && base < rate.minimumTaxableBaseMinor) ||
        (rate.maximumTaxableBaseMinor !== null && base > rate.maximumTaxableBaseMinor)
      )
        taxBefore = 0n

      const applied = within(
        divideRounded(taxBefore * BigInt(10_000 - bp), 10_000n, rate.roundingMode)
      )

      if (rule.mechanism === 'WITHHOLDING') {
        withholding = within(withholding + applied)
      } else {
        added = within(added + applied)
      }

      lines.push({
        taxRuleId: rule.id,
        taxRuleCode: rule.code,
        taxRateId: rate.id,
        rateKey: rate.rateKey,
        mechanism: rule.mechanism,
        treatment: rule.treatment,
        taxableBaseMinor: base.toString(),
        taxBeforeExemptionMinor: taxBefore.toString(),
        exemptionId: exemption?.id ?? null,
        exemptPercentageBasisPoints: bp,
        taxMinor: applied.toString(),
        inclusionMode: 'EXCLUSIVE'
      })
    }
  }

  const totalTax = inclusive ? inputMinor - net : added

  const payable = inclusive ? inputMinor : within(inputMinor + added - withholding)

  const result: TaxCalculateResult = {
    status: 'CALCULATED',
    currencyCode: input.currencyCode,
    currencyMinorUnits: currency.minorUnits,
    inputAmountMinor: input.amountMinor,
    netAmountMinor: within(net).toString(),
    totalTaxMinor: within(totalTax).toString(),
    totalWithholdingMinor: withholding.toString(),
    payableAmountMinor: within(payable).toString(),
    at: input.at,
    lines,
    previewOnly: true
  }

  if (!isMatchingTaxPreview(result, input, currency.minorUnits)) {
    fail()
  }

  return result
}

export class TaxCalculator {
  async calculate(context: RpcContext, input: TaxCalculateRequest): Promise<TaxCalculateResult> {
    if (!isTaxCalculateRequest(input)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const actor = await authorizeTaxOperation(context, TAX_PERMISSIONS.CALCULATE)

    const db = await connectDatabase()

    try {
      return await db.$transaction((tx) => calculateTaxInTransaction(tx, actor.tenantId, input), {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      })
    } catch (error: unknown) {
      if (error instanceof RpcFault) throw error

      if (error instanceof MoneyCalculationError || error instanceof RangeError) fail()

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        ['P2002', 'P2003', 'P2025', 'P2034'].includes(error.code)
      )
        fail()

      throw error
    }
  }
}

export const taxCalculator = new TaxCalculator()
