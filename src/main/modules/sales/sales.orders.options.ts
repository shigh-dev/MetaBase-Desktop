// src/main/modules/sales/sales.orders.options.ts

import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'

import {
  authorizeSalesOperation,
  SALES_PERMISSIONS
} from './sales.permission-definitions'

import { verifySalesScope } from './sales.orders.eligibility'
import { invoicePriceListWhere } from '../pricing/pricing.invoice-options'
import { readSalesFx } from './sales.exchange-rate.service'
import { resolveSalesOrderLine } from './sales.orders.pricing'

import {
  normalizeProductName,
  normalizeProductCode
} from '../../../shared/contracts/products'

import {
  normalizeMoneyDigits
} from '../../../shared/contracts/money-input'

import {
  isInventoryScale
} from '../../../shared/contracts/sales/sales-validation'

import {
  isSalesResourceRequest,
  isSalesResourceResult,
  isSalesUnitsRequest,
  isSalesUnitOption,
  isMatchingSalesUnits,
  isSalesLineQuoteRequest,
  isMatchingSalesLineQuote
} from '../../../shared/contracts/sales/sales-order-options'

import type {
  SalesResourceRequest,
  SalesResourceResult,
  SalesResourceOption,
  SalesUnitsRequest,
  SalesUnitsResult,
  SalesUnitOption,
  SalesLineQuoteRequest,
  SalesLineQuoteResult
} from '../../../shared/contracts/sales/sales-order-options'

type Tx = Prisma.TransactionClient

type OptionData = Pick<
  SalesResourceOption,
  'id' | 'code' | 'name' | 'productId' | 'minorUnits' | 'currencyCode'
>

function listWhere(tenantId: string, legalEntityId: string, now: Date): Prisma.PriceListWhereInput {
  return { tenantId, status: 'ACTIVE', archivedAt: null, type: { in: ['RETAIL','WHOLESALE'] },
    customerGroupKey: null, contractReference: null,
    currency: { is: { status: 'ACTIVE', minorUnits: { gte: 0, lte: 6 } } },
    AND: [{ OR: [{ legalEntityId }, { legalEntityId: null }] },
      { OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: now } }] },
      { OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: now } }] }] }
}
function priceWhere(tenantId: string, priceListId: string, currencyCode: string, now: Date): Prisma.PriceListItemWhereInput {
  return { tenantId, priceListId, currencyCode, status: 'ACTIVE', archivedAt: null,
    taxIncluded: false, unitPriceScaled: { gt: 0n }, effectiveFrom: { lte: now },
    OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: now } }] }
}
async function saleContext(tx: Tx, tenantId: string, q: {legalEntityId:string;branchId:string;priceListId:string;warehouseId:string}, now: Date) {
  const [list, warehouse] = await Promise.all([
    tx.priceList.findFirst({where:{ ...listWhere(tenantId,q.legalEntityId,now), id:q.priceListId },select:{id:true,currencyCode:true}}),
    tx.warehouse.findFirst({where:{tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId,id:q.warehouseId,status:'ACTIVE',archivedAt:null,
      allowShipping:true,allowSalesFulfillment:true,isVirtualWarehouse:false,isQuarantineWarehouse:false,requireLocationTracking:false,requireBinTracking:false},select:{id:true}})
  ])
  if(!list) throw new RpcFault('SALES_PRICE_UNAVAILABLE')
  if(!warehouse) throw new RpcFault('INVALID_REQUEST')
  return { price:priceWhere(tenantId,list.id,list.currencyCode,now), stock:{tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId,
    warehouseId:warehouse.id,status:'CURRENT' as const,storageLocationId:null,storageBinId:null,lotId:null,availableQuantityScaled:{gt:0n}} }
}
async function resources(tx: Tx, tenantId: string, q: SalesResourceRequest): Promise<{total:number;rows:OptionData[]}> {
  const term=q.search.trim(),name=normalizeProductName(term),code=normalizeProductCode(normalizeMoneyDigits(term)),now=new Date()
  const paging={skip:(q.page-1)*q.pageSize,take:q.pageSize}
  const selected=q.selectedId?{id:q.selectedId}:{}
  if(q.kind==='WAREHOUSE'){
    const where:Prisma.WarehouseWhereInput={tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId,...selected,status:'ACTIVE',archivedAt:null,
      allowShipping:true,allowSalesFulfillment:true,isVirtualWarehouse:false,isQuarantineWarehouse:false,requireLocationTracking:false,requireBinTracking:false,
      ...(q.priceTarget?{stockBalances:{some:{tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId,
        productId:q.priceTarget.productId,...(q.priceTarget.productVariantId?{productVariantId:q.priceTarget.productVariantId}:{}),unitId:q.priceTarget.unitId,
        status:'CURRENT',storageLocationId:null,storageBinId:null,lotId:null,availableQuantityScaled:{gt:0n}}}}:{}),
      ...(term?{OR:[{name:{contains:term}},{normalizedName:{contains:name}},{code:{contains:code}}]}:{})}
    const [total,rows]=await Promise.all([tx.warehouse.count({where}),tx.warehouse.findMany({where,...paging,orderBy:[{isDefault:'desc'},{name:'asc'},{id:'asc'}],select:{id:true,code:true,name:true}})])
    return {total,rows:rows.map(r=>({...r,productId:null,minorUnits:null}))}
  }
  if(q.kind==='PRICE_LIST'){
    const base=invoicePriceListWhere(tenantId,q.legalEntityId,now,false,q.priceTarget)
    const where:Prisma.PriceListWhereInput={...base,...selected,...(term?{OR:[{name:{contains:term}},{code:{contains:code}}]}:{})}
    const [total,rows]=await Promise.all([tx.priceList.count({where}),tx.priceList.findMany({where,...paging,orderBy:[{isDefault:'desc'},{name:'asc'},{id:'asc'}],
      select:{id:true,code:true,name:true,currencyCode:true,currency:{select:{minorUnits:true}}}})])
    return {total,rows:rows.map(r=>({id:r.id,code:r.code,name:r.name,productId:null,currencyCode:r.currencyCode,minorUnits:r.currency.minorUnits}))}
  }
  if(q.kind==='CURRENCY'){
    const where:Prisma.CurrencyWhereInput={status:'ACTIVE',minorUnits:{gte:0,lte:6},...(q.selectedCode?{code:q.selectedCode}:{}),
      ...(term?{OR:[{name:{contains:term}},{code:{contains:code}}]}:{})}
    const [total,rows]=await Promise.all([tx.currency.count({where}),tx.currency.findMany({where,...paging,orderBy:{code:'asc'},select:{id:true,code:true,name:true,minorUnits:true}})])
    return {total,rows:rows.map(r=>({...r,productId:null}))}
  }
  if(!q.priceListId||!q.warehouseId) {
    const where:Prisma.ProductVariantWhereInput={tenantId,...selected,status:'ACTIVE',archivedAt:null,isSellable:true,
      product:{is:{tenantId,status:'ACTIVE',archivedAt:null,kind:'STOCK_ITEM',isSellable:true,trackInventory:true,baseUnitId:{not:null},trackLots:false,trackSerialNumbers:false,requiresExpiryDate:false}},
      ...(term?{OR:[{product:{is:{normalizedName:{contains:name}}}},{product:{is:{code:{contains:code}}}},{displayName:{contains:term}},{name:{contains:term}},{variantKey:{contains:code}}]}:{})}
    const [total,rows]=await Promise.all([tx.productVariant.count({where}),tx.productVariant.findMany({where,...paging,
      orderBy:[{product:{name:'asc'}},{variantKey:'asc'},{id:'asc'}],select:{id:true,productId:true,variantKey:true,displayName:true,name:true,isDefault:true,product:{select:{name:true,code:true,hasVariants:true}}}})])
    return {total,rows:rows.map(row=>({id:row.id,productId:row.productId,code:row.product.code,name:!row.product.hasVariants&&row.isDefault?row.product.name:`${row.product.name} · ${row.displayName||row.name||row.variantKey}`,minorUnits:null}))}
  }
  const ctx=await saleContext(tx,tenantId,{...q,priceListId:q.priceListId,warehouseId:q.warehouseId},now)
  const fallback={...ctx.price,productVariantId:null}
  const where:Prisma.ProductVariantWhereInput={tenantId,...selected,status:'ACTIVE',archivedAt:null,isSellable:true,
    stockBalances:{some:ctx.stock},
    product:{is:{tenantId,status:'ACTIVE',archivedAt:null,kind:'STOCK_ITEM',isSellable:true,trackInventory:true,baseUnitId:{not:null},trackLots:false,trackSerialNumbers:false,requiresExpiryDate:false}},
    AND:[{OR:[{priceListItems:{some:ctx.price}},{product:{is:{priceListItems:{some:fallback}}}}]},
      ...(term?[{OR:[{product:{is:{normalizedName:{contains:name}}}},{product:{is:{code:{contains:code}}}},{displayName:{contains:term}},{name:{contains:term}},{variantKey:{contains:code}}]}]:[])]}
  // Filter on the SAME unit, not merely independent product/stock existence.
  // Scan in bounded pages so database parameter limits and total/pagination remain correct.
  const rows:OptionData[]=[]; let total=0
  for(let skip=0;;skip+=200){
    const batch=await tx.productVariant.findMany({where,skip,take:200,orderBy:[{product:{name:'asc'}},{variantKey:'asc'},{id:'asc'}],
      select:{id:true,productId:true,variantKey:true,displayName:true,name:true,isDefault:true,
        stockBalances:{where:ctx.stock,select:{unitId:true}},productUnits:{where:{tenantId,status:'ACTIVE',archivedAt:null,isSalesUnit:true},select:{unitId:true}},
        priceListItems:{where:ctx.price,select:{unitId:true}},
        product:{select:{name:true,code:true,hasVariants:true,baseUnitId:true,productUnits:{where:{tenantId,status:'ACTIVE',archivedAt:null,isSalesUnit:true,productVariantId:null},select:{unitId:true}},priceListItems:{where:fallback,select:{unitId:true}}}}}})
    for(const row of batch){
      const base=row.product.baseUnitId
      if(!base||![...row.productUnits,...row.product.productUnits].some(u=>u.unitId===base)||!row.stockBalances.some(b=>b.unitId===base)||![...row.priceListItems,...row.product.priceListItems].some(p=>p.unitId===base)) continue
      if(total>=paging.skip&&rows.length<paging.take)rows.push({id:row.id,productId:row.productId,code:row.product.code,
        name:!row.product.hasVariants&&row.isDefault?row.product.name:`${row.product.name} · ${row.displayName||row.name||row.variantKey}`,minorUnits:null})
      total++
    }
    if(batch.length<200)break
  }
  return {total,rows}
}

// ------------------------------------------------------------
// Eligible product sales units
// ------------------------------------------------------------

async function units(
  tx: Tx,
  tenantId: string,
  input: SalesUnitsRequest
): Promise<SalesUnitOption[]> {
  const product = await tx.product.findFirst({
    where: {
      tenantId,
      id: input.productId,
      status: 'ACTIVE',
      archivedAt: null,
      isSellable: true,
      kind: 'STOCK_ITEM',
      trackInventory: true
    },

    select: {
      baseUnitId: true,
      allowFractionalQuantity: true,
      hasVariants: true,
      isSystemProtected: true
    }
  })

  if (!product?.baseUnitId) {
    throw new RpcFault('INVALID_REQUEST')
  }

  const variantId = input.productVariantId

  const variant = await tx.productVariant.findFirst({
    where: {
      tenantId,
      productId: input.productId,
      id: variantId,
      status: 'ACTIVE',
      archivedAt: null,
      isSellable: true
    },

    select: {
      id: true
    }
  })

  if (!variant) {
    throw new RpcFault('INVALID_REQUEST')
  }

  const base = await tx.unit.findFirst({
    where: {
      id: product.baseUnitId,
      status: 'ACTIVE',
      archivedAt: null,

      OR: [
        { tenantId: null },
        { tenantId }
      ]
    },

    select: {
      id: true,
      ownerKey: true,
      tenantId: true,
      quantityScale: true
    }
  })

  if (!base || !isInventoryScale(base.quantityScale)) {
    throw new RpcFault('INVALID_REQUEST')
  }

  const assignments = await tx.productUnit.findMany({
    where: {
      tenantId,
      productId: input.productId,
      status: 'ACTIVE',
      archivedAt: null,
      isSalesUnit: true,

      OR: [
        { productVariantId: variantId },
        { productVariantId: null }
      ],

      unit: {
        is: {
          status: 'ACTIVE',
          archivedAt: null,

          OR: [
            { tenantId: null },
            { tenantId }
          ]
        }
      }
    },

    take: 201,

    include: {
      unit: {
        select: {
          id: true,
          ownerKey: true,
          code: true,
          name: true,
          quantityScale: true,
          allowsFractionalQuantity: true
        }
      }
    }
  })

  if (assignments.length > 200) {
    throw new RpcFault('CONFLICT')
  }

  const groups = new Map<string, typeof assignments>()

  for (const row of assignments) {
    const group = groups.get(row.unitId) ?? []

    group.push(row)

    groups.set(row.unitId, group)
  }

  if (groups.size > 100) {
    throw new RpcFault('CONFLICT')
  }

  const now = new Date()

  const conversions = await tx.unitConversion.findMany({
    where: {
      tenantId,
      productId: input.productId,

      status: 'ACTIVE',
      isExact: true,

      fromUnitId: {
        in: [...groups.keys()].filter(
          id => id !== base.id
        )
      },

      toUnitId: base.id,
      toUnitOwnerKey: base.ownerKey,

      effectiveFrom: {
        lte: now
      },

      OR: [
        { effectiveUntil: null },
        { effectiveUntil: { gt: now } }
      ]
    },

    select: {
      fromUnitId: true,
      fromUnitOwnerKey: true,
      numerator: true,
      denominator: true
    },

    take: 201
  })

  if (conversions.length > 200) {
    throw new RpcFault('CONFLICT')
  }

  const conversionsByUnit = new Map<
    string,
    typeof conversions
  >()

  for (const conversion of conversions) {
    const key =
      `${conversion.fromUnitId}:${conversion.fromUnitOwnerKey}`

    const rows = conversionsByUnit.get(key) ?? []

    rows.push(conversion)

    conversionsByUnit.set(key, rows)
  }

  const result: SalesUnitOption[] = []

  for (const group of groups.values()) {
    if (group.length > 2) {
      continue
    }

    const exact = group.filter(
      row => row.productVariantId === variantId
    )

    const applicable = exact.length
      ? exact
      : group.filter(
          row => row.productVariantId === null
        )

    if (applicable.length !== 1) {
      continue
    }

    const assignment = applicable[0]
    const unit = assignment.unit

    if (
      assignment.unitOwnerKey !== unit.ownerKey ||
      !isInventoryScale(assignment.quantityScale) ||
      assignment.quantityScale !== unit.quantityScale ||
      !isInventoryScale(unit.quantityScale)
    ) {
      continue
    }

    const matching = conversionsByUnit.get(
      `${unit.id}:${unit.ownerKey}`
    ) ?? []

    if (
      unit.id !== base.id &&
      matching.length !== 1
    ) {
      continue
    }

    const option: SalesUnitOption = {
      id: unit.id,
      code: unit.code,
      name: assignment.displayName || unit.name,

      quantityScale: assignment.quantityScale,
      baseQuantityScale: base.quantityScale,

      numerator:
        unit.id === base.id
          ? '1'
          : matching[0].numerator.toString(),

      denominator:
        unit.id === base.id
          ? '1'
          : matching[0].denominator.toString(),

      fractional:
        product.allowFractionalQuantity &&
        unit.allowsFractionalQuantity &&
        assignment.allowFractionalQuantity,

      step:
        assignment.quantityStepScaled?.toString() ?? null,

      minimum:
        assignment.minimumSaleQuantityScaled?.toString() ?? null,

      maximum:
        assignment.maximumSaleQuantityScaled?.toString() ?? null,

      preferred: assignment.isDefaultSalesUnit
    }

    if (isSalesUnitOption(option)) {
      result.push(option)
    }
  }

  if(!input.priceListId||!input.warehouseId)return result.filter(row=>row.id===base.id&&row.numerator==='1'&&row.denominator==='1')
  const ctx=await saleContext(tx,tenantId,{...input,priceListId:input.priceListId,warehouseId:input.warehouseId},now)
  const [priced,stock]=await Promise.all([
    tx.priceListItem.findMany({where:{...ctx.price,productId:input.productId,unitId:base.id,
      AND:[{OR:[{productVariantId:input.productVariantId},{productVariantId:null}]}]},select:{id:true},take:1}),
    tx.stockBalance.findMany({where:{...ctx.stock,productId:input.productId,productVariantId:input.productVariantId,unitId:base.id},select:{id:true},take:2})
  ])
  if(!priced.length||stock.length!==1)return []
  return result.filter(row=>row.id===base.id && row.numerator==='1' && row.denominator==='1').sort(
    (a, b) =>
      Number(b.preferred) - Number(a.preferred) ||
      a.name.localeCompare(b.name) ||
      a.id.localeCompare(b.id)
  )
}

// ------------------------------------------------------------
// Sales order options service
// ------------------------------------------------------------

export const salesOrderOptionsService = {
  async quote(
    context: RpcContext,
    input: SalesLineQuoteRequest
  ): Promise<SalesLineQuoteResult> {
    if (!isSalesLineQuoteRequest(input)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const actor = await authorizeSalesOperation(
      context,
      SALES_PERMISSIONS.ORDERS_MANAGE,
      input.legalEntityId,
      input.branchId
    )

    const db = await connectDatabase()

    return db.$transaction(
      async tx => {
        await verifySalesScope(
          tx,
          actor,
          input.legalEntityId,
          input.branchId
        )

        const row = await resolveSalesOrderLine(
          tx,
          actor,
          input.line,
          input.legalEntityId,
          new Date()
        )

        const currency = await tx.currency.findFirst({
          where: {
            code: input.line.currencyCode,
            status: 'ACTIVE'
          },

          select: {
            minorUnits: true
          }
        })

        if (!currency) {
          throw new RpcFault('INVALID_REQUEST')
        }

        const fx=await readSalesFx(tx,{tenantId:actor.tenantId,legalEntityId:input.legalEntityId},input.line.currencyCode,new Date())
        const result: SalesLineQuoteResult = {
          fxRateReference:fx.reference,
          ...input,

          tenantId: actor.tenantId,
          currencyCode: input.line.currencyCode,
          minorUnits: currency.minorUnits,

          unitPriceScaled:
            row.unitPriceScaled.toString(),

          unitPriceScale:
            row.unitPriceScale,

          grossAmountMinor:
            row.grossAmountMinor.toString(),

          priceListId:
            row.priceListId,

          priceListItemId:
            row.priceListItemId
        }

        if (
          !isMatchingSalesLineQuote(
            result,
            input,
            actor.tenantId
          )
        ) {
          throw new RpcFault('CONFLICT')
        }

        return result
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable
      }
    )
  },

  async list(
    context: RpcContext,
    input: SalesResourceRequest
  ): Promise<SalesResourceResult> {
    if (!isSalesResourceRequest(input)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const actor = await authorizeSalesOperation(
      context,
      SALES_PERMISSIONS.ORDERS_MANAGE,
      input.legalEntityId,
      input.branchId
    )

    const db = await connectDatabase()

    return db.$transaction(
      async tx => {
        await verifySalesScope(
          tx,
          actor,
          input.legalEntityId,
          input.branchId
        )

        const { rows, total } = await resources(
          tx,
          actor.tenantId,
          input
        )

        const result: SalesResourceResult = {
          items: rows.map(row => ({
            ...row,

            tenantId: actor.tenantId,
            legalEntityId: input.legalEntityId,
            branchId: input.branchId,
            kind: input.kind
          })),

          total,
          page: input.page,
          pageSize: input.pageSize,

          totalPages: Math.ceil(
            total / input.pageSize
          )
        }

        if (
          !isSalesResourceResult(
            result,
            input,
            actor.tenantId
          )
        ) {
          throw new RpcFault('CONFLICT')
        }

        return result
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable
      }
    )
  },

  async units(
    context: RpcContext,
    input: SalesUnitsRequest
  ): Promise<SalesUnitsResult> {
    if (!isSalesUnitsRequest(input)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const actor = await authorizeSalesOperation(
      context,
      SALES_PERMISSIONS.ORDERS_MANAGE,
      input.legalEntityId,
      input.branchId
    )

    const db = await connectDatabase()

    return db.$transaction(
      async tx => {
        await verifySalesScope(
          tx,
          actor,
          input.legalEntityId,
          input.branchId
        )

        const result: SalesUnitsResult = {
          ...input,

          tenantId: actor.tenantId,

          items: await units(
            tx,
            actor.tenantId,
            input
          )
        }

        if (
          !isMatchingSalesUnits(
            result,
            input,
            actor.tenantId
          )
        ) {
          throw new RpcFault('CONFLICT')
        }

        return result
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable
      }
    )
  }
}