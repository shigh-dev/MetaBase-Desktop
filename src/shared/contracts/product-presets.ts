// src/shared/contracts/product-presets.ts

export type PresetUnitGroup =
  | 'COUNT'
  | 'MASS'
  | 'VOLUME'
  | 'LENGTH'
  | 'AREA'
  | 'TIME'

export type PresetLanguage = 'fa' | 'ps' | 'en'

export const PRESET_UNIT_GROUPS: readonly PresetUnitGroup[] = [
  'COUNT',
  'MASS',
  'VOLUME',
  'LENGTH',
  'AREA',
  'TIME'
]

function unit<C extends string>(
  code: C,
  dimension: PresetUnitGroup,
  fa: string,
  ps: string,
  en: string,
  symbol: string,
  fractional: boolean,
  system: 'METRIC' | 'IMPERIAL' | 'CUSTOM' = 'CUSTOM'
) {
  return {
    code,
    dimension,
    names: { fa, ps, en },
    symbol,
    fractional,
    system
  }
}

export const PRESET_UNITS = [
  unit('AF-PCS', 'COUNT', 'عدد', 'عدد', 'Piece', 'pcs', false),
  unit('AF-PACK', 'COUNT', 'بسته', 'بسته', 'Pack', 'pack', false),
  unit('AF-CTN', 'COUNT', 'کارتن', 'کارتن', 'Carton', 'ctn', false),

  unit('AF-G', 'MASS', 'گرام', 'ګرام', 'Gram', 'g', true, 'METRIC'),
  unit('AF-KG', 'MASS', 'کیلوگرام', 'کیلوګرام', 'Kilogram', 'kg', true, 'METRIC'),
  unit('AF-T', 'MASS', 'تن', 'ټن', 'Tonne', 't', true, 'METRIC'),

  unit('AF-ML', 'VOLUME', 'میلی‌لیتر', 'ملي لیتر', 'Millilitre', 'ml', true, 'METRIC'),
  unit('AF-L', 'VOLUME', 'لیتر', 'لیتر', 'Litre', 'L', true, 'METRIC'),

  unit('AF-M', 'LENGTH', 'متر', 'متر', 'Metre', 'm', true, 'METRIC')
] as const

export type PresetUnit = (typeof PRESET_UNITS)[number]

export type PresetUnitCode = PresetUnit['code']

export const DEFAULT_PRESET_UNIT: PresetUnitCode = 'AF-PCS'

export function findPresetUnit(
  code: unknown
): PresetUnit | undefined {
  return PRESET_UNITS.find((unit) => unit.code === code)
}

export function nextProductCode(
  codes: readonly string[]
): string | null {
  let maximum = 0n

  for (const code of codes) {
    if (!/^PRD-[0-9]+$/.test(code)) continue

    const number = BigInt(code.slice(4))

    if (number > maximum) maximum = number
  }

  const result = `PRD-${(maximum + 1n)
    .toString()
    .padStart(6, '0')}`

  return result.length <= 40 ? result : null
}