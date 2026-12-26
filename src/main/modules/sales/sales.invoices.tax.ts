import { isCurrencyCode } from '../../../shared/contracts/money'
// src\main\modules\sales\sales.invoices.tax.ts
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { Prisma } from '../../../../generated/prisma/client'

export type InvoiceSourceLine = Prisma.SalesOrderLineGetPayload<object>
export type PostedDeliveryLine = Prisma.DeliveryNoteLineGetPayload<object>

export interface DerivedInvoiceLine {
  readonly delivery: PostedDeliveryLine
  readonly source: InvoiceSourceLine
  readonly gross: bigint
  readonly discount: bigint
  readonly taxable: bigint
  readonly tax: bigint
  readonly total: bigint
}

import { isInvoiceLabor } from '../../../shared/contracts/invoice-labor'
import type { InvoiceLabor } from '../../../shared/contracts/invoice-labor'

const LIMIT = 9223372036854775807n

function exactPart(amount: bigint, part: bigint, whole: bigint): bigint {
  if (amount < 0n || amount > LIMIT || part <= 0n || whole <= 0n || part > whole ||
    amount * part % whole !== 0n) throw new RpcFault('CONFLICT')
  const result = amount * part / whole
  if (result > LIMIT) throw new RpcFault('CONFLICT')
  return result
}

export function deriveSalesInvoiceLine(
  source: InvoiceSourceLine, delivery: PostedDeliveryLine
): DerivedInvoiceLine {
  if (source.status === 'DRAFT' || source.status === 'CANCELLED' ||
    !isCurrencyCode(source.currencyCode) ||
    !source.confirmedQuantityScaled || !source.confirmedBaseQuantityScaled ||
    source.confirmedQuantityScaled <= 0n || source.confirmedBaseQuantityScaled <= 0n ||
    delivery.status !== 'POSTED' || delivery.postedQuantityScaled <= 0n ||
    delivery.postedBaseQuantityScaled <= 0n ||
    delivery.postedQuantityScaled !== delivery.requestedQuantityScaled ||
    delivery.postedBaseQuantityScaled !== delivery.requestedBaseQuantityScaled ||
    delivery.postedQuantityScaled > source.confirmedQuantityScaled ||
    delivery.postedBaseQuantityScaled > source.confirmedBaseQuantityScaled ||
    delivery.postedQuantityScaled > source.deliveredQuantityScaled ||
    delivery.postedBaseQuantityScaled > source.deliveredBaseQuantityScaled ||
    delivery.quantityScale !== source.quantityScale ||
    delivery.baseQuantityScale !== source.baseQuantityScale ||
    delivery.unitId !== source.unitId || delivery.unitOwnerKey !== source.unitOwnerKey ||
    delivery.productId !== source.productId ||
    delivery.productVariantId !== source.productVariantId ||
    delivery.conversionNumerator !== source.conversionNumerator ||
    delivery.conversionDenominator !== source.conversionDenominator ||
    delivery.lineKey !== source.lineKey || delivery.salesOrderLineId !== source.id ||
    source.taxIncluded || source.discountMinor < 0n || source.taxMinor < 0n ||
    source.grossAmountMinor <= 0n || source.taxableAmountMinor < 0n ||
    source.taxableAmountMinor !== source.grossAmountMinor - source.discountMinor ||
    source.lineTotalMinor !== source.taxableAmountMinor + source.taxMinor ||
    source.lineTotalMinor > LIMIT) throw new RpcFault('CONFLICT')
  const part = delivery.postedQuantityScaled
  const whole = source.confirmedQuantityScaled
  const gross = exactPart(source.grossAmountMinor, part, whole)
  const discount = exactPart(source.discountMinor, part, whole)
  const taxable = exactPart(source.taxableAmountMinor, part, whole)
  const tax = exactPart(source.taxMinor, part, whole)
  const total = exactPart(source.lineTotalMinor, part, whole)
  if (gross <= 0n || taxable !== gross - discount || total !== taxable + tax) {
    throw new RpcFault('CONFLICT')
  }
  return { delivery, source, gross, discount, taxable, tax, total }
}

export interface InvoiceCurrencyTotals {
  readonly currencyCode: string
  readonly count: number
  readonly gross: bigint
  readonly discount: bigint
  readonly taxable: bigint
  readonly tax: bigint
  readonly total: bigint
  readonly labor: bigint
}

export function sumSalesInvoiceCurrencies(
  lines: readonly DerivedInvoiceLine[], labor?: InvoiceLabor
): readonly InvoiceCurrencyTotals[] {
  const rows = new Map<string, InvoiceCurrencyTotals>()
  for (const line of lines) {
    const key = line.source.currencyCode
    if (!isCurrencyCode(key)) throw new RpcFault('CONFLICT')
    const before = rows.get(key)
    const row: InvoiceCurrencyTotals = {
      currencyCode: key, count: (before?.count ?? 0) + 1,
      gross: (before?.gross ?? 0n) + line.gross,
      discount: (before?.discount ?? 0n) + line.discount,
      taxable: (before?.taxable ?? 0n) + line.taxable,
      tax: (before?.tax ?? 0n) + line.tax,
      labor: 0n, total: (before?.total ?? 0n) + line.total
    }
    if (row.gross > LIMIT || row.discount > LIMIT || row.taxable > LIMIT ||
      row.tax > LIMIT || row.total > LIMIT) throw new RpcFault('CONFLICT')
    rows.set(key, row)
  }
  if (!lines.length || rows.size < 1 || rows.size > 2) throw new RpcFault('CONFLICT')
  if (labor !== undefined) {
    if (!isInvoiceLabor(labor)) throw new RpcFault('INVALID_REQUEST')
    const row = rows.get(labor.currencyCode), fee = BigInt(labor.amountMinor)
    if (!row || row.total + fee > LIMIT) throw new RpcFault('INVALID_REQUEST')
    rows.set(labor.currencyCode, { ...row, labor: fee, total: row.total + fee })
  }
  return [...rows.values()].sort((a, b) => a.currencyCode.localeCompare(b.currencyCode))
}
