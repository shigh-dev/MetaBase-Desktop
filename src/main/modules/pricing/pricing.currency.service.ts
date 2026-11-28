// src/main/modules/pricing/pricing.currency.service.ts

import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'

import {
  isCurrencyGetRequest,
  isCurrencyListRequest
} from '../../../shared/contracts/pricing'

import type {
  CurrencyGetRequest,
  CurrencyListRequest,
  CurrencyListResult,
  CurrencyRecord
} from '../../../shared/contracts/pricing'

import {
  currencySearchCodes,
  isCurrencyReference
} from '../../../shared/contracts/currency-reference'

import {
  normalizeMoneyDigits
} from '../../../shared/contracts/money-input'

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
  const record: CurrencyRecord = {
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

  if (!isCurrencyReference(record)) {
    throw new RpcFault('INTERNAL_ERROR')
  }

  return record
}

export class PricingCurrencyService {
  async list(
    context: RpcContext,
    request: CurrencyListRequest
  ): Promise<CurrencyListResult> {
    if (!isCurrencyListRequest(request)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    await authorizePricingOperation(
      context,
      PRICING_PERMISSIONS.CURRENCIES_VIEW
    )

    const search = request.search?.trim() ?? ''
    const localCodes = currencySearchCodes(search)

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
              { narrowSymbol: { contains: search } },
              {
                numericCode: {
                  contains: normalizeMoneyDigits(search)
                }
              },
              ...(localCodes.length > 0
                ? [{ code: { in: localCodes } }]
                : [])
            ]
          }
        : {})
    }

    const db = await connectDatabase()

    const [items, total] = await db.$transaction([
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
      throw new RpcFault('INVALID_PAYLOAD')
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

    return found ? toRecord(found) : null
  }
}

export const pricingCurrencyService =
  new PricingCurrencyService()