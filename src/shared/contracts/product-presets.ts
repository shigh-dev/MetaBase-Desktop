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
  unit('AF-PAIR', 'COUNT', 'جفت', 'جوړه', 'Pair', 'pair', false),
  unit('AF-PACK', 'COUNT', 'بسته', 'بسته', 'Pack', 'pack', false),
  unit('AF-CTN', 'COUNT', 'کارتن', 'کارتن', 'Carton', 'ctn', false),
  unit('AF-BAG', 'COUNT', 'بوجی', 'بوجۍ', 'Bag', 'bag', false),
  unit('AF-DOZEN', 'COUNT', 'دوجین', 'درجن', 'Dozen', 'dz', false),
  unit('AF-BTL', 'COUNT', 'بوتل', 'بوتل', 'Bottle', 'btl', false),
  unit('AF-CAN', 'COUNT', 'قوطی', 'قطۍ', 'Can', 'can', false),
  unit('AF-SET', 'COUNT', 'ست', 'سیټ', 'Set', 'set', false),

  unit('AF-G', 'MASS', 'گرام', 'ګرام', 'Gram', 'g', true, 'METRIC'),
  unit('AF-KG', 'MASS', 'کیلوگرام', 'کیلوګرام', 'Kilogram', 'kg', true, 'METRIC'),
  unit('AF-T', 'MASS', 'تن', 'ټن', 'Tonne', 't', true, 'METRIC'),
  unit('AF-SER', 'MASS', 'سیر', 'سېر', 'Ser', 'ser', true),
  unit('AF-MAN', 'MASS', 'من', 'من', 'Man', 'man', true),

  unit('AF-ML', 'VOLUME', 'میلی‌لیتر', 'ملي لیتر', 'Millilitre', 'ml', true, 'METRIC'),
  unit('AF-L', 'VOLUME', 'لیتر', 'لیتر', 'Litre', 'L', true, 'METRIC'),
  unit('AF-GAL', 'VOLUME', 'گالن', 'ګیلن', 'Gallon', 'gal', true),
  unit('AF-M3', 'VOLUME', 'متر مکعب', 'مکعب متر', 'Cubic metre', 'm³', true, 'METRIC'),

  unit('AF-MM', 'LENGTH', 'میلی‌متر', 'ملي متر', 'Millimetre', 'mm', true, 'METRIC'),
  unit('AF-CM', 'LENGTH', 'سانتی‌متر', 'سانتي متر', 'Centimetre', 'cm', true, 'METRIC'),
  unit('AF-M', 'LENGTH', 'متر', 'متر', 'Metre', 'm', true, 'METRIC'),
  unit('AF-FT', 'LENGTH', 'فوت', 'فوټ', 'Foot', 'ft', true, 'IMPERIAL'),
  unit('AF-YD', 'LENGTH', 'یارد', 'یارډ', 'Yard', 'yd', true, 'IMPERIAL'),

  unit('AF-CM2', 'AREA', 'سانتی‌متر مربع', 'مربع سانتي متر', 'Square centimetre', 'cm²', true, 'METRIC'),
  unit('AF-M2', 'AREA', 'متر مربع', 'مربع متر', 'Square metre', 'm²', true, 'METRIC'),
  unit('AF-FT2', 'AREA', 'فوت مربع', 'مربع فوټ', 'Square foot', 'ft²', true, 'IMPERIAL'),

  unit('AF-H', 'TIME', 'ساعت', 'ساعت', 'Hour', 'h', true),
  unit('AF-DAY', 'TIME', 'روز', 'ورځ', 'Day', 'day', true)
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

    if (number > maximum) {
      maximum = number
    }
  }

  const result = `PRD-${(maximum + 1n)
    .toString()
    .padStart(6, '0')}`

  return result.length <= 40 ? result : null
}