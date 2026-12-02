// src/main/database/standard-units.ts

import type { Prisma, PrismaClient } from '../../../generated/prisma/client'
import { PRESET_UNITS } from '../../shared/contracts/product-presets'
import type { PresetUnit } from '../../shared/contracts/product-presets'

export const STANDARD_UNIT_OWNER_KEY = 'SYSTEM:AF-PRESET'

const unitSelect = {
  tenantId: true,
  ownerKey: true,
  code: true,
  status: true,
  archivedAt: true,
  isSystemProtected: true,
  isStandard: true,
  dimension: true,
  system: true,
  allowsFractionalQuantity: true,
  quantityScale: true
} as const satisfies Prisma.UnitSelect

type StandardUnitRecord = Prisma.UnitGetPayload<{ select: typeof unitSelect }>

export function isValidStandardUnit(
  unit: StandardUnitRecord,
  preset: PresetUnit
): boolean {
  return (
    unit.tenantId === null &&
    unit.ownerKey === STANDARD_UNIT_OWNER_KEY &&
    unit.code === preset.code &&
    unit.status === 'ACTIVE' &&
    unit.archivedAt === null &&
    unit.isSystemProtected &&
    unit.isStandard &&
    unit.dimension === preset.dimension &&
    unit.system === preset.system &&
    unit.allowsFractionalQuantity === preset.fractional &&
    unit.quantityScale === (preset.fractional ? 6 : 0)
  )
}

export async function initializeStandardUnits(prisma: PrismaClient): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.unit.findMany({
      where: {
        ownerKey: STANDARD_UNIT_OWNER_KEY,
        code: { in: PRESET_UNITS.map((preset) => preset.code) }
      },
      select: unitSelect
    })
    const byCode = new Map(existing.map((unit) => [unit.code, unit]))
    const missing: Prisma.UnitCreateManyInput[] = []
    const activatedAt = new Date()

    for (const preset of PRESET_UNITS) {
      const unit = byCode.get(preset.code)

      if (unit) {
        if (!isValidStandardUnit(unit, preset)) {
          throw new Error('DATABASE_STANDARD_UNIT_INVALID')
        }
        continue
      }

      missing.push({
        tenantId: null,
        ownerKey: STANDARD_UNIT_OWNER_KEY,
        code: preset.code,
        name: preset.names.fa,
        normalizedName: preset.names.fa.normalize('NFKC').trim().toLocaleLowerCase('en-US'),
        symbol: preset.symbol,
        dimension: preset.dimension,
        system: preset.system,
        status: 'ACTIVE',
        isStandard: true,
        isSystemProtected: true,
        allowsFractionalQuantity: preset.fractional,
        quantityScale: preset.fractional ? 6 : 0,
        localization: preset.names,
        activatedAt
      })
    }

    if (missing.length > 0) {
      const created = await tx.unit.createMany({ data: missing })

      if (created.count !== missing.length) {
        throw new Error('DATABASE_STANDARD_UNIT_INITIALIZATION_FAILED')
      }
    }
  })
}
