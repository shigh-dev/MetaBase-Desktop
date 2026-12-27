// src/main/modules/purchasing/purchasing.orders.eligibility.ts
import { invoiceListQuote } from '../pricing/pricing.invoice-options'
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import {
  authorizeProductOperation,
  PRODUCT_PERMISSIONS
} from '../products/products.permissions'
import { convertInventoryQuantityExact } from '../../../shared/contracts/purchasing-validation'
import type { PurchaseOrderLineDraft } from '../../../shared/contracts/purchase-orders'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { resolvePurchaseSubtotal } from './purchasing.policies'
import type { ResolvedPurchaseOrderLine } from './purchasing.policies'

type Tx = Prisma.TransactionClient

export async function canProvisionPurchaseBaseVariant(
  context: RpcContext,
  actor: PurchasingActor
): Promise<boolean> {
  try {
    const catalog = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.MANAGE
    )

    return catalog.tenantId === actor.tenantId &&
      catalog.userId === actor.userId &&
      catalog.deviceId === actor.deviceId
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') {
      return false
    }

    throw error
  }
}

export async function ensurePurchaseBaseVariant(
  tx: Tx,
  actor: PurchasingActor,
  productId: string
): Promise<string> {
  const product = await tx.product.findFirst({
    where: {
      tenantId: actor.tenantId,
      id: productId,
      status: 'ACTIVE',
      archivedAt: null,
      kind: 'STOCK_ITEM',
      trackInventory: true,
      isPurchasable: true,
      hasVariants: false,
      isSystemProtected: false,
      baseUnitId: { not: null }
    },
    select: {
      isSellable: true,
      isPurchasable: true,
      isReturnable: true
    }
  })

  if (!product) throw new RpcFault('INVALID_REQUEST')

  const variants = await tx.productVariant.findMany({
    where: {
      tenantId: actor.tenantId,
      productId
    },
    select: {
      id: true,
      status: true,
      archivedAt: true,
      isDefault: true,
      variantKey: true,
      sourceKey: true,
      isPurchasable: true
    },
    take: 2
  })

  if (variants.length) {
    const row = variants[0]

    if (
      variants.length !== 1 ||
      row.status !== 'ACTIVE' ||
      row.archivedAt !== null ||
      !row.isDefault ||
      !row.isPurchasable ||
      row.variantKey !== 'BASE' ||
      row.sourceKey !== 'METABASE:BASE_VARIANT_V1'
    ) {
      throw new RpcFault('CONFLICT')
    }

    return row.id
  }

  const row = await tx.productVariant.create({
    data: {
      tenantId: actor.tenantId,
      productId,
      variantKey: 'BASE',
      sourceKey: 'METABASE:BASE_VARIANT_V1',
      status: 'ACTIVE',
      isDefault: true,
      isSellable: product.isSellable,
      isPurchasable: product.isPurchasable,
      isReturnable: product.isReturnable,
      activatedAt: new Date(),
      createdById: actor.userId,
      updatedById: actor.userId,
      originDeviceId: actor.deviceId
    },
    select: { id: true }
  })

  return row.id
}

export async function verifyPurchaseOrderScope(
  tx: Tx,
  actor: PurchasingActor,
  legalEntityId: string,
  branchId: string
): Promise<void> {
  const [tenant, entity, branch] = await Promise.all([
    tx.tenant.findFirst({
      where: {
        id: actor.tenantId,
        status: 'ACTIVE',
        archivedAt: null
      },
      select: { id: true }
    }),

    tx.legalEntity.findFirst({
      where: {
        tenantId: actor.tenantId,
        id: legalEntityId,
        status: 'ACTIVE',
        archivedAt: null
      },
      select: { id: true }
    }),

    tx.branch.findFirst({
      where: {
        tenantId: actor.tenantId,
        legalEntityId,
        id: branchId,
        status: 'ACTIVE',
        archivedAt: null
      },
      select: { id: true }
    })
  ])

  if (!tenant || !entity || !branch) {
    throw new RpcFault('INVALID_REQUEST')
  }
}

export async function verifyPurchaseSupplier(
  tx: Tx,
  actor: PurchasingActor,
  supplierPartyId: string,
  sensitiveRead: boolean
): Promise<void> {
  const party = await tx.party.findFirst({
    where: {
      id: supplierPartyId,
      tenantId: actor.tenantId,
      archivedAt: null
    },
    select: {
      status: true,
      privacyLevel: true,
      isSensitive: true,
      mergedIntoPartyId: true
    }
  })

  if (!party || party.status !== 'ACTIVE' || party.mergedIntoPartyId !== null) {
    throw new RpcFault('INVALID_REQUEST')
  }

  if (
    (party.isSensitive || party.privacyLevel !== 'TENANT') &&
    !sensitiveRead
  ) {
    throw new RpcFault('ACCESS_DENIED')
  }

  const role = await tx.partyRole.findFirst({
    where: {
      tenantId: actor.tenantId,
      partyId: supplierPartyId,
      roleType: 'SUPPLIER',
      status: 'ACTIVE',
      archivedAt: null
    },
    select: { id: true }
  })

  if (!role) throw new RpcFault('INVALID_REQUEST')
}

export async function verifyPurchaseReceivingWarehouse(
  tx: Tx,
  actor: PurchasingActor,
  legalEntityId: string,
  branchId: string,
  receivingWarehouseId: string | null
): Promise<void> {
  if (receivingWarehouseId === null) return

  const warehouse = await tx.warehouse.findFirst({
    where: {
      tenantId: actor.tenantId,
      legalEntityId,
      branchId,
      id: receivingWarehouseId,
      status: 'ACTIVE',
      archivedAt: null,
      allowReceiving: true,
      allowPurchaseReceiving: true,
      isVirtualWarehouse: false
    },
    select: { id: true }
  })

  if (!warehouse) throw new RpcFault('INVALID_REQUEST')
}

const productSelect = {
  id: true, code: true, name: true, baseUnitId: true, trackLots: true,
  trackSerialNumbers: true, requiresExpiryDate: true, allowFractionalQuantity: true
} as const satisfies Prisma.ProductSelect
const variantSelect = {
  id: true, productId: true, variantKey: true, displayName: true, name: true
} as const satisfies Prisma.ProductVariantSelect
const unitSelect = {
  id: true, tenantId: true, ownerKey: true, code: true, name: true,
  quantityScale: true, allowsFractionalQuantity: true
} as const satisfies Prisma.UnitSelect
const assignmentSelect = {
  id: true, productId: true, unitId: true, unitOwnerKey: true, productVariantId: true,
  quantityScale: true, quantityStepScaled: true, minimumPurchaseQuantityScaled: true,
  maximumPurchaseQuantityScaled: true, allowFractionalQuantity: true, priceOverrideAllowed:true
} as const satisfies Prisma.ProductUnitSelect
const conversionSelect = {
  productId: true, fromUnitId: true, fromUnitOwnerKey: true, toUnitId: true,
  toUnitOwnerKey: true, numerator: true, denominator: true
} as const satisfies Prisma.UnitConversionSelect

function distinct(values: readonly string[]): string[] {
  return [...new Set(values)]
}

function key(...values: (string | null)[]): string {
  return JSON.stringify(values)
}

function group<K, V>(rows: readonly V[], identity: (row: V) => K): Map<K, V[]> {
  const result = new Map<K, V[]>()
  for (const row of rows) {
    const id = identity(row)
    const bucket = result.get(id)
    if (bucket) bucket.push(row)
    else result.set(id, [row])
  }
  return result
}

export async function resolvePurchaseOrderLines(
  tx: Tx, actor: PurchasingActor,
  inputs: readonly PurchaseOrderLineDraft[], at: Date, legalEntityId?:string
): Promise<ResolvedPurchaseOrderLine[]> {
  if (inputs.length < 1 || inputs.length > 100) throw new RpcFault('INVALID_REQUEST')
  const variantIds = inputs.map(input => {
    if (input.productVariantId === null) throw new RpcFault('INVALID_REQUEST')
    return input.productVariantId
  })
  const tenantId = actor.tenantId
  const [products, variants, currencies] = await Promise.all([
    tx.product.findMany({ where: { tenantId, id: { in: distinct(inputs.map(line => line.productId)) },
      status: 'ACTIVE', archivedAt: null, isPurchasable: true, kind: 'STOCK_ITEM',
      trackInventory: true }, select: productSelect }),
    tx.productVariant.findMany({ where: { tenantId, id: { in: distinct(variantIds) },
      status: 'ACTIVE', archivedAt: null, isPurchasable: true }, select: variantSelect }),
    tx.currency.findMany({ where: { code: { in: distinct(inputs.map(line => line.currencyCode)) },
      status: 'ACTIVE' }, select: { code: true, minorUnits: true } })
  ])
  const productMap = new Map(products.map(row => [row.id, row]))
  const variantMap = new Map(variants.map(row => [key(row.productId, row.id), row]))
  const currencyMap = new Map(currencies.map(row => [row.code, row]))
  const unitIds = distinct([...inputs.map(line => line.unitId),
    ...products.flatMap(row => row.baseUnitId === null ? [] : [row.baseUnitId])])
  const unitRows = await tx.unit.findMany({ where: { id: { in: unitIds }, status: 'ACTIVE',
    archivedAt: null, OR: [{ tenantId: null }, { tenantId }] }, select: unitSelect })
  const unitMap = new Map(unitRows.map(row => [row.id, row]))
  const prepared = inputs.map((input, index) => {
    const product = productMap.get(input.productId)
    const variant = variantMap.get(key(input.productId, variantIds[index]))
    const unit = unitMap.get(input.unitId)
    const currency = currencyMap.get(input.currencyCode)
    const baseUnit = product?.baseUnitId ? unitMap.get(product.baseUnitId) : undefined
    if (!product || !variant || !unit || !currency || !baseUnit) throw new RpcFault('INVALID_REQUEST')
    return { input, product, variant, unit, currency, baseUnit }
  })
  const assignmentFilters = [...new Map(prepared.map(({ product, variant, unit }) =>
    [key(product.id, unit.id, unit.ownerKey, variant.id), {
      productId: product.id, unitId: unit.id, unitOwnerKey: unit.ownerKey,
      OR: [{ productVariantId: variant.id }, { productVariantId: null }] as Prisma.ProductUnitWhereInput[]
    }] as const)).values()]
  const conversionFilters = [...new Map(prepared.filter(row => row.unit.id !== row.baseUnit.id)
    .map(({ product, unit, baseUnit }) => [key(product.id, unit.id, unit.ownerKey, baseUnit.id, baseUnit.ownerKey), {
      productId: product.id, fromUnitId: unit.id, fromUnitOwnerKey: unit.ownerKey,
      toUnitId: baseUnit.id, toUnitOwnerKey: baseUnit.ownerKey
    }] as const)).values()]
  const assignments: Prisma.ProductUnitGetPayload<{ select: typeof assignmentSelect }>[] = []
  const conversions: Prisma.UnitConversionGetPayload<{ select: typeof conversionSelect }>[] = []
  for (let offset = 0; offset < assignmentFilters.length; offset += 25) {
    const filters = assignmentFilters.slice(offset, offset + 25)
    const rows = await tx.productUnit.findMany({ where: { tenantId, status: 'ACTIVE',
      archivedAt: null, isPurchaseUnit: true, OR: filters },
      select: assignmentSelect, take: filters.length * 2 + 1 })
    if (rows.length > filters.length * 2) throw new RpcFault('INVALID_REQUEST')
    assignments.push(...rows)
  }
  for (let offset = 0; offset < conversionFilters.length; offset += 25) {
    const filters = conversionFilters.slice(offset, offset + 25)
    const rows = await tx.unitConversion.findMany({ where: { tenantId, status: 'ACTIVE',
      archivedAt: null, isExact: true, effectiveFrom: { lte: at },
      AND: [{ OR: filters }, { OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: at } }] }] },
      select: conversionSelect, take: filters.length + 1 })
    if (rows.length > filters.length) throw new RpcFault('INVALID_REQUEST')
    conversions.push(...rows)
  }
  const uniqueAssignments = new Map(assignments.map(row => [row.id, row]))
  const assignmentMap = group([...uniqueAssignments.values()], row => key(row.productId, row.unitId, row.unitOwnerKey))
  const conversionMap = group(conversions, row => key(row.productId, row.fromUnitId, row.fromUnitOwnerKey,
    row.toUnitId, row.toUnitOwnerKey))
  const result:ResolvedPurchaseOrderLine[]=[]
  for(const {input,product,variant,unit,currency,baseUnit} of prepared){
    const units = (assignmentMap.get(key(product.id, unit.id, unit.ownerKey)) ?? [])
      .filter(row => row.productVariantId === variant.id || row.productVariantId === null)
    const rows = conversionMap.get(key(product.id, unit.id, unit.ownerKey, baseUnit.id, baseUnit.ownerKey)) ?? []
    if (
      !product ||
      !variant ||
      !unit ||
      !currency ||
      !product.baseUnitId ||
      (unit.tenantId !== null && unit.tenantId !== actor.tenantId)
    ) {
      throw new RpcFault('INVALID_REQUEST')
    }

    if (currency.minorUnits < 0 || currency.minorUnits > 6) {
      throw new RpcFault('INVALID_REQUEST')
    }

    if (
      !baseUnit ||
      (baseUnit.tenantId !== null && baseUnit.tenantId !== actor.tenantId)
    ) {
      throw new RpcFault('INVALID_REQUEST')
    }

    if (
      input.quantityScale > unit.quantityScale ||
      baseUnit.quantityScale !== input.baseQuantityScale
    ) {
      throw new RpcFault('INVALID_REQUEST')
    }

    if (units.length > 2) throw new RpcFault('INVALID_REQUEST')

    const exact = units.filter(row => row.productVariantId === variant.id)

    const applicable = exact.length
      ? exact
      : units.filter(row => row.productVariantId === null)

    if (applicable.length !== 1) {
      throw new RpcFault('INVALID_REQUEST')
    }

    const purchaseUnit = applicable[0]
    const quantity = BigInt(input.orderedQuantityScaled)

    if (
      purchaseUnit.quantityScale !== input.quantityScale ||

      purchaseUnit.quantityStepScaled !== null &&
        (
          purchaseUnit.quantityStepScaled <= 0n ||
          quantity % purchaseUnit.quantityStepScaled !== 0n
        ) ||

      purchaseUnit.minimumPurchaseQuantityScaled !== null &&
        quantity < purchaseUnit.minimumPurchaseQuantityScaled ||

      purchaseUnit.maximumPurchaseQuantityScaled !== null &&
        quantity > purchaseUnit.maximumPurchaseQuantityScaled ||

      !purchaseUnit.allowFractionalQuantity &&
        quantity % (10n ** BigInt(input.quantityScale)) !== 0n ||

      !unit.allowsFractionalQuantity &&
        quantity % (10n ** BigInt(input.quantityScale)) !== 0n ||

      !product.allowFractionalQuantity &&
        quantity % (10n ** BigInt(input.quantityScale)) !== 0n
    ) {
      throw new RpcFault('INVALID_REQUEST')
    }

    if (unit.id === baseUnit.id) {
      if (
        BigInt(input.conversionNumerator) !==
        BigInt(input.conversionDenominator)
      ) {
        throw new RpcFault('INVALID_REQUEST')
      }
    } else {
      if (
        rows.length !== 1 ||
        rows[0].numerator !== BigInt(input.conversionNumerator) ||
        rows[0].denominator !== BigInt(input.conversionDenominator)
      ) {
        throw new RpcFault('INVALID_REQUEST')
      }
    }

    const base = convertInventoryQuantityExact({
      quantityScaled: input.orderedQuantityScaled,
      quantityScale: input.quantityScale,
      baseQuantityScale: input.baseQuantityScale,
      numerator: input.conversionNumerator,
      denominator: input.conversionDenominator
    })

    if (!base || BigInt(base) <= 0n) {
      throw new RpcFault('INVALID_REQUEST')
    }

    let priceListId:string|null=null,priceListItemId:string|null=null
    const subtotal=resolvePurchaseSubtotal(input,currency.minorUnits)
    if(input.priceSelectionMode==='LIST'){
      if(!legalEntityId||!input.priceListId)throw new RpcFault('INVALID_REQUEST')
      const quote=await invoiceListQuote(tx,actor.tenantId,legalEntityId,at,true,{...input,priceListId:input.priceListId})
      if(quote.unitPriceScaled!==input.unitPriceScaled||quote.unitPriceScale!==input.unitPriceScale||BigInt(quote.subtotalMinor)!==subtotal)throw new RpcFault('CONFLICT')
      priceListId=quote.priceListId;priceListItemId=quote.priceListItemId
    }else if(input.priceSelectionMode==='MANUAL'&&(!purchaseUnit.priceOverrideAllowed||BigInt(input.unitPriceScaled)<=0n))throw new RpcFault('INVALID_REQUEST')
    result.push({
      input, priceListId,priceListItemId,
      productCode: product.code,
      productName: product.name,
      variantKey: variant.variantKey,
      variantName: variant.displayName ?? variant.name,
      unitOwnerKey: unit.ownerKey,
      unitCode: unit.code,
      unitName: unit.name,
      baseQuantityScaled: BigInt(base),
      subtotalMinor: subtotal,
      requiresLotTracking: product.trackLots,
      requiresSerialTracking: product.trackSerialNumbers,
      requiresExpiryDate: product.requiresExpiryDate
    })
  }
  return result
}

export async function resolvePurchaseOrderLine(
  tx: Tx, actor: PurchasingActor, input: PurchaseOrderLineDraft, at: Date
): Promise<ResolvedPurchaseOrderLine> {
  return (await resolvePurchaseOrderLines(tx, actor, [input], at))[0]
}
