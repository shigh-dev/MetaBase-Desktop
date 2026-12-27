// src/main/modules/products/products.presets.service.ts

import { requireSelectableUnit } from "../catalog/catalog.unit-visibility"
import type { CreateProductRequest } from "../../../shared/contracts/products"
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

import {
  STANDARD_UNIT_OWNER_KEY,
  isValidStandardUnit
} from '../../database/standard-units'

export async function allocateProductCode(
  tx: Prisma.TransactionClient,
  tenantId: string
): Promise<string> {
  const rows = await tx.$queryRaw<{ code: string }[]>`
    WITH candidates(code) AS (
      SELECT "code" FROM "Product" WHERE "tenantId" = ${tenantId} AND "code" LIKE 'PRD-%'
      UNION ALL
      SELECT "resourceCodeSnapshot" FROM "AuditEvent"
      WHERE "tenantId" = ${tenantId} AND "resourceType" = 'PRODUCT' AND "actionCode" IN ('PRODUCT_DELETE', 'PRODUCT_DELETE_OPENING_REVERSAL')
        AND "resourceCodeSnapshot" LIKE 'PRD-%'
    )
    SELECT code FROM candidates
    WHERE substr(code, 1, 4) = 'PRD-' AND length(code) > 4 AND substr(code, 5) NOT GLOB '*[^0-9]*'
    ORDER BY length(ltrim(substr(code, 5), '0')) DESC, ltrim(substr(code, 5), '0') DESC
    LIMIT 1
  `
  const code = nextProductCode(rows.map(row => row.code))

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

  const unit = await tx.unit.findUnique({
    where: {
      ownerKey_code: {
        ownerKey: STANDARD_UNIT_OWNER_KEY,
        code: preset.code
      }
    }
  })

  if (!unit || !isValidStandardUnit(unit, preset)) {
    throw new RpcFault('PRODUCT_BASE_UNIT_INVALID')
  }

  return unit
}

export async function resolveProductCreationUnit(tx: Prisma.TransactionClient, tenantId: string, request: CreateProductRequest) {
  const id = request.baseUnitId ?? (request.presetUnitCode ? (await resolvePresetUnit(tx, request.presetUnitCode)).id : null)
  const unit = id ? await requireSelectableUnit(tx, tenantId, id) : null
  if (!unit || !Number.isInteger(unit.quantityScale) || unit.quantityScale < 0 || unit.quantityScale > 6) throw new RpcFault('PRODUCT_BASE_UNIT_INVALID')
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
