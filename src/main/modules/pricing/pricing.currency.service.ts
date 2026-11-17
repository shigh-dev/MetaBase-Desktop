// src/main/modules/pricing/pricing.currency.service.ts
// Currency is a GLOBAL reference table, not tenant-owned mutable data.
// This service authorizes the tenant's access but never modifies Currency.

import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type {
  CurrencyGetRequest,
  CurrencyListRequest,
  CurrencyListResult,
  CurrencyRecord
} from '../../../shared/contracts/pricing'
import {
  isCurrencyGetRequest,
  isCurrencyListRequest
} from '../../../shared/contracts/pricing'
import {
  authorizePricingOperation,
  PRICING_PERMISSIONS
} from './pricing.permissions'

const currencySelect = {
  id: true,
  code: true,
  numericCode: true,
  name: true,
  nativeName: true,
  symbol: true,
  narrowSymbol: true,
  minorUnits: true,
  status: true,
  isIso4217: true,
  isCustom: true,
  description: true,
  version: true
} as const satisfies Prisma.CurrencySelect

type CurrencyRow = Prisma.CurrencyGetPayload<{
  select: typeof currencySelect
}>

function toRecord(row: CurrencyRow): CurrencyRecord {
  return {
    id: row.id,
    code: row.code,
    numericCode: row.numericCode,
    name: row.name,
    nativeName: row.nativeName,
    symbol: row.symbol,
    narrowSymbol: row.narrowSymbol,
    minorUnits: row.minorUnits,
    status: row.status,
    isIso4217: row.isIso4217,
    isCustom: row.isCustom,
    description: row.description,
    version: row.version
  }
}

export class PricingCurrencyService {
  async list(
    context: RpcContext,
    request: CurrencyListRequest
  ): Promise<CurrencyListResult> {
    if (!isCurrencyListRequest(request)) {
      // Also checked by the RPC validator. Fail closed if called directly.
      throw new Error('PRICING_INVALID_CURRENCY_LIST_REQUEST')
    }

    await authorizePricingOperation(
      context,
      PRICING_PERMISSIONS.CURRENCIES_VIEW
    )

    const search = request.search?.trim() ?? ''
    const where: Prisma.CurrencyWhereInput = {
      ...(request.status && request.status !== 'ALL'
        ? { status: request.status }
        : {}),
      ...(search
        ? {
            OR: [
              { code: { contains: search.toUpperCase() } },
              { name: { contains: search } },
              { nativeName: { contains: search } },
              { symbol: { contains: search } },
              { numericCode: { contains: search } }
            ]
          }
        : {})
    }

    const db = await connectDatabase()
    const [items, total] = await Promise.all([
      db.currency.findMany({
        where,
        select: currencySelect,
        orderBy: [{ code: 'asc' }],
        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),
      db.currency.count({ where })
    ])

    return {
      items: items.map(toRecord),
      total,
      page: request.page,
      pageSize: request.pageSize
    }
  }

  async get(
    context: RpcContext,
    request: CurrencyGetRequest
  ): Promise<CurrencyRecord | null> {
    if (!isCurrencyGetRequest(request)) {
      throw new Error('PRICING_INVALID_CURRENCY_GET_REQUEST')
    }

    await authorizePricingOperation(
      context,
      PRICING_PERMISSIONS.CURRENCIES_VIEW
    )

    const db = await connectDatabase()
    const found = await db.currency.findUnique({
      where: { code: request.currencyCode },
      select: currencySelect
    })

    // null is intentional: an unknown code must not become INTERNAL_ERROR.
    return found ? toRecord(found) : null
  }
}

export const pricingCurrencyService = new PricingCurrencyService()
