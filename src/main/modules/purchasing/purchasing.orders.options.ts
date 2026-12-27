// src/main/modules/purchasing/purchasing.orders.options.ts
import { invoicePriceListWhere, invoiceListQuote } from '../pricing/pricing.invoice-options'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { authorizePurchasingOperation, PURCHASING_PERMISSIONS } from './purchasing.permission-definitions'
import { verifyPurchaseOrderScope, canProvisionPurchaseBaseVariant } from './purchasing.orders.eligibility'
import { normalizeProductName, normalizeProductCode } from '../../../shared/contracts/products'
import { normalizeMoneyDigits } from '../../../shared/contracts/money-input'
import { isPurchaseCurrency, isInventoryScale } from '../../../shared/contracts/purchasing-validation'
import {
  isPurchaseResourceRequest, isMatchingPurchaseResource, isPurchaseUnitsRequest,
  isPurchaseUnitOption, isPurchaseLineQuoteRequest
} from '../../../shared/contracts/purchase-order-options'
import type {
  PurchaseResourceRequest, PurchaseResourceResult, PurchaseResourceOption,
  PurchaseUnitsRequest, PurchaseUnitsResult, PurchaseUnitOption, PurchaseLineQuoteRequest, PurchaseLineQuoteResult
} from '../../../shared/contracts/purchase-order-options'

type Tx = Prisma.TransactionClient

type OptionData = Pick<PurchaseResourceOption, 'id' | 'code' | 'name' | 'productId' | 'productVariantId' | 'minorUnits' | 'currencyCode'>

async function mayReadSensitive(context: RpcContext): Promise<boolean> {
  try {
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

async function resources(tx: Tx, tenantId: string, q: PurchaseResourceRequest, sensitive: boolean, provision: boolean): Promise<{
  total: number; rows: OptionData[]
}> {
  const term = q.search.trim()
  const name = normalizeProductName(term)
  const code = normalizeProductCode(normalizeMoneyDigits(term))
  const paging = { skip: (q.page - 1) * q.pageSize, take: q.pageSize }
  const selected = q.selectedId ? { id: q.selectedId } : {}

  if (q.kind === 'SUPPLIER') {
    const where: Prisma.PartyWhereInput = {
      tenantId, ...selected, status: 'ACTIVE', archivedAt: null,
      mergedIntoPartyId: null,
      roles: { some: { tenantId, roleType: 'SUPPLIER', status: 'ACTIVE', archivedAt: null } },
      ...(!sensitive ? { privacyLevel: 'TENANT', isSensitive: false } : {}),
      ...(term ? { OR: [{ normalizedName: { contains: name } }, { code: { contains: code } }] } : {})
    }
    const exact = Boolean(q.selectedId)
    const rows = await tx.party.findMany({ where, ...(exact ? { skip: 0, take: 2 } : paging),
      orderBy: [{ displayName: 'asc' }, { code: 'asc' }, { id: 'asc' }],
      select: { id: true, code: true, displayName: true } })
    const total = exact ? rows.length : await tx.party.count({ where })
    if (exact && q.page > 1) return { total, rows: [] }
    return { total, rows: rows.map(row => ({ id: row.id, code: row.code,
      name: row.displayName, productId: null, productVariantId: null, minorUnits: null })) }
  }

  if (q.kind === 'WAREHOUSE') {
    const stock=q.priceTarget?{tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId,productId:q.priceTarget.productId,
      ...(q.priceTarget.productVariantId?{productVariantId:q.priceTarget.productVariantId}:{}),unitId:q.priceTarget.unitId,status:'CURRENT' as const}:null
    // Existing product/warehouse associations narrow choices. New products have no balance yet.
    const hasAssociation=stock?await tx.warehouse.count({where:{tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId,status:'ACTIVE',archivedAt:null,allowReceiving:true,allowPurchaseReceiving:true,isVirtualWarehouse:false,stockBalances:{some:stock}}}):0
    const where: Prisma.WarehouseWhereInput = {
      tenantId, legalEntityId: q.legalEntityId, branchId: q.branchId, ...selected,
      status: 'ACTIVE', archivedAt: null, allowReceiving: true,
      allowPurchaseReceiving: true, isVirtualWarehouse: false,
      ...(stock && hasAssociation>0?{stockBalances:{some:stock}}:{}),
      ...(term ? { OR: [{ name: { contains: term } }, { normalizedName: { contains: name } },
        { code: { contains: code } }] } : {})
    }
    const exact = Boolean(q.selectedId)
    const rows = await tx.warehouse.findMany({ where, ...(exact ? { skip: 0, take: 2 } : paging),
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }, { id: 'asc' }],
      select: { id: true, code: true, name: true } })
    const total = exact ? rows.length : await tx.warehouse.count({ where })
    if (exact && q.page > 1) return { total, rows: [] }
    return { total, rows: rows.map(row => ({ ...row, productId: null, productVariantId: null, minorUnits: null })) }
  }

  if(q.kind==='PRICE_LIST'){
    const where:Prisma.PriceListWhereInput={...invoicePriceListWhere(tenantId,q.legalEntityId,new Date(),true,q.priceTarget),...selected,...(q.priceCurrencyCode?{currencyCode:q.priceCurrencyCode}:{}),
      ...(term?{OR:[{name:{contains:term}},{code:{contains:code}}]}:{})}
    const [total,rows]=await Promise.all([tx.priceList.count({where}),tx.priceList.findMany({where,...paging,orderBy:[{name:'asc'},{id:'asc'}],
      select:{id:true,code:true,name:true,currencyCode:true,currency:{select:{minorUnits:true}}}})])
    return {total,rows:rows.map(r=>({id:r.id,code:r.code,name:r.name,currencyCode:r.currencyCode,minorUnits:r.currency.minorUnits,productId:null,productVariantId:null}))}
  }
  if (q.kind === 'CURRENCY') {
    const settings = q.baseOnly ? await tx.legalEntitySettings.findFirst({
      where: { tenantId, legalEntityId: q.legalEntityId },
      select: { functionalCurrencyCode: true }
    }) : null
    if (q.baseOnly && (!settings || !isPurchaseCurrency(settings.functionalCurrencyCode)))
      throw new RpcFault('SETUP_REQUIRED')
    const currencyCode = q.baseOnly ? settings!.functionalCurrencyCode : q.selectedCode
    if (q.baseOnly && q.selectedCode && q.selectedCode !== currencyCode) return { total: 0, rows: [] }
    const where: Prisma.CurrencyWhereInput = {
      ...selected, ...(currencyCode ? { code: currencyCode } : {}), status: 'ACTIVE',
      minorUnits: { gte: 0, lte: 6 },
      ...(term ? { OR: [{ name: { contains: term } }, { code: { contains: code } }] } : {})
    }
    const exact = Boolean(q.selectedId || q.selectedCode || q.baseOnly)
    const rows = await tx.currency.findMany({ where, ...(exact ? { skip: 0, take: 2 } : paging), orderBy: { code: 'asc' },
      select: { id: true, code: true, name: true, minorUnits: true } })
    const total = exact ? rows.length : await tx.currency.count({ where })
    if (exact && q.page > 1) return { total, rows: [] }
    return { total, rows: rows.map(row => ({ ...row, productId: null, productVariantId: null })) }
  }

  const where: Prisma.ProductVariantWhereInput = {
    tenantId, ...selected, status: 'ACTIVE', archivedAt: null, isPurchasable: true,
    product: { is: { tenantId, status: 'ACTIVE', archivedAt: null, kind: 'STOCK_ITEM',
      isPurchasable: true, trackInventory: true, baseUnitId: { not: null } } },
    ...(term ? { OR: [
      { product: { is: { normalizedName: { contains: name } } } },
      { product: { is: { code: { contains: code } } } },
      { displayName: { contains: term } }, { name: { contains: term } },
      { variantKey: { contains: code } }
    ] } : {})
  }
  const variantTotal = await tx.productVariant.count({ where })
  const simpleWhere: Prisma.ProductWhereInput = {
    tenantId, ...selected, status: 'ACTIVE', archivedAt: null, kind: 'STOCK_ITEM',
    isPurchasable: true, trackInventory: true, hasVariants: false, isSystemProtected: false,
    baseUnitId: { not: null }, variants: { none: {} },
    ...(term ? { OR: [{ normalizedName: { contains: name } }, { code: { contains: code } }] } : {})
  }
  const simpleTotal = provision ? await tx.product.count({ where: simpleWhere }) : 0
  const variantTake = Math.min(paging.take, Math.max(0, variantTotal - paging.skip))
  const variants = variantTake ? await tx.productVariant.findMany({ where, skip: paging.skip, take: variantTake,
    orderBy: [{ product: { name: 'asc' } }, { variantKey: 'asc' }, { id: 'asc' }],
    select: { id: true, productId: true, variantKey: true, displayName: true, name: true, isDefault: true,
      product: { select: { name: true, code: true, hasVariants: true } } } }) : []
  const simpleTake = Math.min(paging.take - variantTake, Math.max(0, simpleTotal - Math.max(0, paging.skip - variantTotal)))
  const simple = simpleTake ? await tx.product.findMany({ where: simpleWhere,
    skip: Math.max(0, paging.skip - variantTotal), take: simpleTake,
    orderBy: [{ name: 'asc' }, { code: 'asc' }, { id: 'asc' }], select: { id: true, code: true, name: true } }) : []
  const rows: OptionData[] = [...variants.map(row => ({ id: row.id, productId: row.productId,
    productVariantId: row.id, code: row.product.code,
    name: !row.product.hasVariants && row.isDefault ? row.product.name :
      `${row.product.name} · ${row.displayName || row.name || row.variantKey}`, minorUnits: null })),
    ...simple.map(row => ({ ...row, productId: row.id, productVariantId: null, minorUnits: null }))]
  if (new Set(rows.map(row => row.id)).size !== rows.length) throw new RpcFault('CONFLICT')
  return { total: variantTotal + simpleTotal, rows }

}

async function units(tx: Tx, tenantId: string, input: PurchaseUnitsRequest): Promise<PurchaseUnitOption[]> {
  const product = await tx.product.findFirst({ where: { tenantId, id: input.productId,
    status: 'ACTIVE', archivedAt: null, isPurchasable: true, kind: 'STOCK_ITEM', trackInventory: true },
    select: { baseUnitId: true, allowFractionalQuantity: true, hasVariants: true, isSystemProtected: true } })
  if (!product?.baseUnitId) throw new RpcFault('INVALID_REQUEST')
  const variantId = input.productVariantId
  if (variantId === null) {
    if (product.hasVariants || product.isSystemProtected || await tx.productVariant.findFirst({ where: { tenantId, productId: input.productId }, select: { id: true } }))
      throw new RpcFault('CONFLICT')
  } else {
    const variant = await tx.productVariant.findFirst({ where: { tenantId, productId: input.productId,
      id: variantId, status: 'ACTIVE', archivedAt: null, isPurchasable: true }, select: { id: true } })
    if (!variant) throw new RpcFault('INVALID_REQUEST')
  }
  const base = await tx.unit.findFirst({ where: { id: product.baseUnitId, status: 'ACTIVE', archivedAt: null,
    OR: [{ tenantId: null }, { tenantId }] },
    select: { id: true, ownerKey: true, quantityScale: true } })
  if (!base || !isInventoryScale(base.quantityScale)) throw new RpcFault('INVALID_REQUEST')
  const assignments = await tx.productUnit.findMany({ where: {
    tenantId, productId: input.productId, status: 'ACTIVE', archivedAt: null, isPurchaseUnit: true,
    ...(variantId ? { OR: [{ productVariantId: variantId }, { productVariantId: null }] } : { productVariantId: null }),
    unit: { is: { status: 'ACTIVE', archivedAt: null, OR: [{ tenantId: null }, { tenantId }] } }
  }, take: 201, include: { unit: { select: { id: true, ownerKey: true, code: true, name: true,
    quantityScale: true, allowsFractionalQuantity: true } } } })
  if (assignments.length > 200) throw new RpcFault('CONFLICT')
  const groups = new Map<string, typeof assignments>()
  for (const row of assignments) {
    const group = groups.get(row.unitId) ?? []
    group.push(row)
    groups.set(row.unitId, group)
  }
  if (groups.size > 100) throw new RpcFault('CONFLICT')
  const now = new Date()
  const conversionIds = [...groups.keys()].filter(id => id !== base.id)
  const conversions = conversionIds.length ? await tx.unitConversion.findMany({ where: {
    tenantId, productId: input.productId, status: 'ACTIVE', archivedAt: null, isExact: true,
    fromUnitId: { in: conversionIds },
    toUnitId: base.id, toUnitOwnerKey: base.ownerKey,
    effectiveFrom: { lte: now }, OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: now } }]
  }, select: { fromUnitId: true, fromUnitOwnerKey: true, numerator: true, denominator: true }, take: 201 }) : []
  if (conversions.length > 200) throw new RpcFault('CONFLICT')
  const conversionsByUnit = new Map<string, typeof conversions>()
  for (const row of conversions) {
    const key = JSON.stringify([row.fromUnitId, row.fromUnitOwnerKey])
    const bucket = conversionsByUnit.get(key)
    if (bucket) bucket.push(row)
    else conversionsByUnit.set(key, [row])
  }
  const result: PurchaseUnitOption[] = []
  for (const group of groups.values()) {
    if (group.length > 2) continue
    const exact = group.filter(row => row.productVariantId === variantId)
    const applicable = exact.length ? exact : group.filter(row => row.productVariantId === null)
    if (applicable.length !== 1) continue
    const assignment = applicable[0]
    const unit = assignment.unit
    if (!isInventoryScale(assignment.quantityScale) || assignment.quantityScale > unit.quantityScale ||
      !isInventoryScale(unit.quantityScale)) continue
    const matching = conversionsByUnit.get(JSON.stringify([unit.id, unit.ownerKey])) ?? []
    if (unit.id !== base.id && matching.length !== 1) continue
    const option: PurchaseUnitOption = {
      id: unit.id, code: unit.code, name: assignment.displayName || unit.name,
      quantityScale: assignment.quantityScale, baseQuantityScale: base.quantityScale,
      numerator: unit.id === base.id ? '1' : matching[0].numerator.toString(),
      denominator: unit.id === base.id ? '1' : matching[0].denominator.toString(),
      fractional: product.allowFractionalQuantity && unit.allowsFractionalQuantity && assignment.allowFractionalQuantity,
      step: assignment.quantityStepScaled?.toString() ?? null,
      minimum: assignment.minimumPurchaseQuantityScaled?.toString() ?? null,
      maximum: assignment.maximumPurchaseQuantityScaled?.toString() ?? null,
      preferred: assignment.isDefaultPurchaseUnit
    }
    if (isPurchaseUnitOption(option)) result.push(option)
  }
  return result.sort((a, b) => Number(b.preferred) - Number(a.preferred) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
}

export const purchaseOrderOptionsService = {
  async quote(context:RpcContext,input:PurchaseLineQuoteRequest):Promise<PurchaseLineQuoteResult>{
    if(!isPurchaseLineQuoteRequest(input)||!input.line.priceListId)throw new RpcFault('INVALID_PAYLOAD')
    const actor=await authorizePurchasingOperation(context,PURCHASING_PERMISSIONS.ORDERS_MANAGE,input.legalEntityId,input.branchId)
    const db=await connectDatabase()
    return db.$transaction(async tx=>{
      await verifyPurchaseOrderScope(tx,actor,input.legalEntityId,input.branchId)
      const quote=await invoiceListQuote(tx,actor.tenantId,input.legalEntityId,new Date(),true,{...input.line,priceListId:input.line.priceListId!})
      return {...input,tenantId:actor.tenantId,priceListId:quote.priceListId,priceListItemId:quote.priceListItemId,unitPriceScaled:quote.unitPriceScaled,unitPriceScale:quote.unitPriceScale,subtotalMinor:quote.subtotalMinor}
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
  },
  async list(context: RpcContext, input: PurchaseResourceRequest): Promise<PurchaseResourceResult> {
    if (!isPurchaseResourceRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.ORDERS_MANAGE,
      input.legalEntityId, input.branchId)
    const sensitive = input.kind === 'SUPPLIER' && await mayReadSensitive(context)
    const provision = input.kind === 'PRODUCT' && await canProvisionPurchaseBaseVariant(context, actor)
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await verifyPurchaseOrderScope(tx, actor, input.legalEntityId, input.branchId)
      const { rows, total } = await resources(tx, actor.tenantId, input, sensitive, provision)
      const items = rows.map(row => ({ ...row, tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId, kind: input.kind }))
      if (!Number.isSafeInteger(total) || total < 0 || ((input.selectedId || input.selectedCode || input.baseOnly) && total > 1) || items.length !== Math.min(input.pageSize,
        Math.max(0, total - (input.page - 1) * input.pageSize)) ||
        items.some(row => !isMatchingPurchaseResource(row, input, actor.tenantId))) throw new RpcFault('CONFLICT')
      return { items, total, page: input.page, pageSize: input.pageSize, totalPages: Math.ceil(total / input.pageSize) }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  },
  async units(context: RpcContext, input: PurchaseUnitsRequest): Promise<PurchaseUnitsResult> {
    if (!isPurchaseUnitsRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.ORDERS_MANAGE,
      input.legalEntityId, input.branchId)
    if (input.productVariantId === null && !await canProvisionPurchaseBaseVariant(context, actor)) throw new RpcFault('ACCESS_DENIED')
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await verifyPurchaseOrderScope(tx, actor, input.legalEntityId, input.branchId)
      return { ...input, tenantId: actor.tenantId, items: await units(tx, actor.tenantId, input) }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  }
}
