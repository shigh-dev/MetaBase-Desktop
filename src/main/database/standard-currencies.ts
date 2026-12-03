// src/main/database/standard-currencies.ts

import type { PrismaClient, Prisma } from '../../../generated/prisma/client'

const standards: readonly Prisma.CurrencyCreateManyInput[] = [
  { code: 'AFN', numericCode: '971', name: 'Afghan Afghani', nativeName: 'افغانی', symbol: '؋', narrowSymbol: '؋', minorUnits: 2, status: 'ACTIVE', isIso4217: true, isCustom: false },
  { code: 'USD', numericCode: '840', name: 'US Dollar', nativeName: 'US Dollar', symbol: '$', narrowSymbol: '$', minorUnits: 2, status: 'ACTIVE', isIso4217: true, isCustom: false }
]

export async function initializeStandardCurrencies(prisma: PrismaClient): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.currency.findMany({
      where: { code: { in: standards.map((row) => row.code) } },
      select: { code: true }
    })
    const codes = new Set(existing.map((row) => row.code))
    const missing = standards.filter((row) => !codes.has(row.code))
    if (missing.length > 0) {
      const result = await tx.currency.createMany({ data: missing })
      if (result.count !== missing.length) throw new Error('DATABASE_STANDARD_CURRENCY_INITIALIZATION_FAILED')
    }
  })
}
