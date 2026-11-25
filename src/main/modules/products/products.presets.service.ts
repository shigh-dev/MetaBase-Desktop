// src/main/modules/products/products.presets.service.ts

import type { Prisma } from '../../../../generated/prisma/client'

import {
  findPresetUnit,
  nextProductCode
} from '../../../shared/contracts/product-presets'

import type {
  PresetUnitCode
} from '../../../shared/contracts/product-presets'

import type {
  ProductValues
} from '../../../shared/contracts/products'

import { RpcFault } from '../../platform/ipc/rpc-router'

import type { ProductActor } from './products.permissions'

const OWNER_KEY = 'SYSTEM:AF-PRESET'

export async function allocateProductCode(
  tx: Prisma.TransactionClient,
  tenantId: string
): Promise<string> {
  const rows = await tx.product.findMany({
    where: {
      tenantId,
      code: { startsWith: 'PRD-' }
    },
    select: {
      code: true
    }
  })

  const code = nextProductCode(
    rows.map((row) => row.code)
  )

  if (code === null) {
    throw new RpcFault('PRODUCT_DUPLICATE_VALUE')
  }

  return code
}

export async function resolvePresetUnit(
  tx: Prisma.TransactionClient,
  code: PresetUnitCode
) {
  const preset = findPresetUnit(code)

  if (!preset) {
    throw new RpcFault('PRODUCT_BASE_UNIT_INVALID')
  }

  const scale = preset.fractional ? 6 : 0

  const unit = await tx.unit.upsert({
    where: {
      ownerKey_code: {
        ownerKey: OWNER_KEY,
        code: preset.code
      }
    },
    create: {
      tenantId: null,
      ownerKey: OWNER_KEY,
      code: preset.code,
      name: preset.names.fa,
      normalizedName: preset.names.fa
        .normalize('NFKC')
        .trim()
        .toLocaleLowerCase('en-US'),
      symbol: preset.symbol,
      dimension: preset.dimension,
      system: preset.system,
      status: 'ACTIVE',
      isStandard: true,
      isSystemProtected: true,
      allowsFractionalQuantity: preset.fractional,
      quantityScale: scale,
      localization: preset.names,
      activatedAt: new Date()
    },
    update: {}
  })

  if (
    unit.tenantId !== null ||
    unit.ownerKey !== OWNER_KEY ||
    unit.status !== 'ACTIVE' ||
    unit.archivedAt !== null ||
    !unit.isSystemProtected ||
    !unit.isStandard ||
    unit.dimension !== preset.dimension ||
    unit.system !== preset.system ||
    unit.allowsFractionalQuantity !== preset.fractional ||
    unit.quantityScale !== scale
  ) {
    throw new RpcFault('PRODUCT_BASE_UNIT_INVALID')
  }

  return unit
}

export async function createDefaultProductUnit(
  tx: Prisma.TransactionClient,
  actor: ProductActor,
  productId: string,
  unit: Awaited<ReturnType<typeof resolvePresetUnit>>,
  values: ProductValues
): Promise<void> {
  await tx.productUnit.create({
    data: {
      tenantId: actor.tenantId,
      productId,
      productVariantId: null,

      unitId: unit.id,
      unitOwnerKey: unit.ownerKey,

      targetKey: 'PRODUCT',
      status: 'ACTIVE',

      isBaseUnit: true,

      isStockUnit: values.trackInventory,
      isDefaultStockUnit: values.trackInventory,

      isSalesUnit: values.isSellable,
      isDefaultSalesUnit: values.isSellable,

      isPurchaseUnit: values.isPurchasable,
      isDefaultPurchaseUnit: values.isPurchasable,

      allowFractionalQuantity:
        unit.allowsFractionalQuantity,

      quantityScale: unit.quantityScale,

      createdById: actor.userId,
      updatedById: actor.userId,
      originDeviceId: actor.deviceId,

      activatedAt: new Date()
    }
  })
}