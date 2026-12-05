// src/main/modules/pricing/pricing.sheet.service.ts

import type { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizePricingOperation, PRICING_PERMISSIONS } from './pricing.permissions'
import { authorizeProductOperation, PRODUCT_PERMISSIONS } from '../products/products.permissions'
import { authorizeWarehouseOperation, WAREHOUSE_PERMISSIONS } from '../warehouses/warehouses.permission-definitions'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from '../inventory/inventory.permission-definitions'
import { normalizeProductName, normalizeProductCode } from '../../../shared/contracts/products'
import { normalizeMoneyDigits } from '../../../shared/contracts/money-input'
import { isCurrencyMinorUnits, isMoneyScale } from '../../../shared/contracts/money'
import { INVENTORY_INT64_MAX } from '../../../shared/contracts/inventory-validation'
import type { InventoryBranchScope } from '../../../shared/contracts/inventory-validation'
import { summarizeInventoryProduct, OVERVIEW_MAX_BALANCES } from '../../../shared/contracts/inventory-overview'
import { comparePriceTiers, eligiblePriceTier, validPriceQuantity } from '../../../shared/contracts/price-selection'
import type { PriceQuoteRequest } from '../../../shared/contracts/pricing'
import {
  isPriceSheetOptionsRequest, isPriceSheetOptionsResult, isPriceSheetRequest, isPriceSheetResult,
  PRICE_SHEET_REFERENCE_LIMIT, PRICE_SHEET_PRINT_LIMIT, PRICE_SHEET_PAGE_SIZE, isPriceSheetPrintRequest
} from '../../../shared/contracts/pricing/product-price-sheet'
import type {
  PriceSheetList, PriceSheetOptionsRequest, PriceSheetOptionsResult, PriceSheetRequest, PriceSheetResult, SheetPrice, SheetStock, PriceSheetRow, PriceSheetPrintRequest
} from '../../../shared/contracts/pricing/product-price-sheet'

type Tx = Prisma.TransactionClient
const listSelect = { id: true, code: true, name: true, type: true, currencyCode: true, legalEntityId: true, unitPriceScale: true, effectiveUntil: true, currency: { select: { minorUnits: true } } } as const
const unitSelect = { id: true, tenantId: true, ownerKey: true, name: true, status: true, archivedAt: true, quantityScale: true, allowsFractionalQuantity: true } as const
const assignmentSelect = {
  productVariantId: true, unitId: true, unitOwnerKey: true, isSalesUnit: true, isPurchaseUnit: true,
  isDefaultSalesUnit: true, isDefaultPurchaseUnit: true, quantityScale: true, allowFractionalQuantity: true,
  quantityStepScaled: true, minimumSaleQuantityScaled: true, maximumSaleQuantityScaled: true,
  minimumPurchaseQuantityScaled: true, maximumPurchaseQuantityScaled: true, unit: { select: unitSelect }
} as const
const itemSelect = {
  id: true, priceListId: true, productVariantId: true, unitId: true, unitOwnerKey: true,
  currencyCode: true, minimumQuantityScaled: true, quantityScale: true, priority: true,
  effectiveFrom: true, effectiveUntil: true, unitPriceScale: true, unitPriceScaled: true,
  minimumAllowedPriceScaled: true, maximumAllowedPriceScaled: true, taxIncluded: true
} as const
const balanceSelect = {
  unitId: true, status: true, quantityScale: true, onHandQuantityScaled: true, reservedQuantityScaled: true,
  availableQuantityScaled: true, quarantinedQuantityScaled: true, damagedQuantityScaled: true, sourceMovementCount: true
} as const

type ListRow = Prisma.PriceListGetPayload<{ select: typeof listSelect }>
type Assignment = Prisma.ProductUnitGetPayload<{ select: typeof assignmentSelect }>
type Item = Prisma.PriceListItemGetPayload<{ select: typeof itemSelect }>

export async function authorizeSheet(context: RpcContext, scope: InventoryBranchScope, purchase: boolean): Promise<string> {
  const actor = await authorizePricingOperation(context, PRICING_PERMISSIONS.VIEW)
  const product = await authorizeProductOperation(context, PRODUCT_PERMISSIONS.VIEW)
  const inventory = await authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.BALANCES_VIEW, scope.legalEntityId, scope.branchId)
  const warehouse = await authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.VIEW, scope.legalEntityId, scope.branchId)
  if ([product, inventory, warehouse].some(row => row.tenantId !== actor.tenantId || row.userId !== actor.userId || row.deviceId !== actor.deviceId) ||
    inventory.sessionId !== actor.sessionId || warehouse.sessionId !== actor.sessionId) throw new RpcFault('ACCESS_DENIED')
  if (purchase) {
    const buyer = await authorizePricingOperation(context, PRICING_PERMISSIONS.ITEMS_MANAGE)
    if (buyer.tenantId !== actor.tenantId || buyer.userId !== actor.userId || buyer.sessionId !== actor.sessionId) throw new RpcFault('ACCESS_DENIED')
  }
  return actor.tenantId
}

async function validateScope(tx: Tx, tenantId: string, scope: InventoryBranchScope): Promise<void> {
  const branch = await tx.branch.findFirst({ where: { tenantId, id: scope.branchId, legalEntityId: scope.legalEntityId,
    status: 'ACTIVE', archivedAt: null, legalEntity: { status: 'ACTIVE', archivedAt: null } }, select: { id: true } })
  if (!branch) throw new RpcFault('ACCESS_DENIED')
}

function listWhere(tenantId: string, scope: InventoryBranchScope, at: Date | null, kind: 'SALE' | 'PURCHASE'): Prisma.PriceListWhereInput {
  return { tenantId, status: 'ACTIVE', archivedAt: null, customerGroupKey: null, contractReference: null,
    type: kind === 'PURCHASE' ? 'PURCHASE_REFERENCE' : { in: ['RETAIL', 'WHOLESALE'] },
    currency: { status: 'ACTIVE' }, AND: [
      { OR: [{ legalEntityId: null }, { legalEntityId: scope.legalEntityId }] },
      ...(at ? [{ OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: at } }] },
        { OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: at } }] }] : [])
    ] }
}

function listRecord(row: ListRow): PriceSheetList {
  if (row.type !== 'RETAIL' && row.type !== 'WHOLESALE' && row.type !== 'PURCHASE_REFERENCE') throw new RpcFault('CONFLICT')
  if (!isMoneyScale(row.unitPriceScale) || !isCurrencyMinorUnits(row.currency.minorUnits)) throw new RpcFault('CONFLICT')
  return { id: row.id, code: row.code, name: row.name, type: row.type, currencyCode: row.currencyCode, legalEntityId: row.legalEntityId }
}

function noPrice(state: Exclude<SheetPrice['state'], 'CURRENT'>): SheetPrice {
  return { state, amount: null, scale: null, unit: null, taxIncluded: null }
}

function sheetPrice(tenantId: string, entity: string, at: Date, list: ListRow, product: {
  id: string; status: string; hasVariants: boolean; isSellable: boolean; isPurchasable: boolean; allowFractionalQuantity: boolean;
  productUnits: Assignment[]; priceListItems: Item[]
}): SheetPrice {
  const purchase = list.type === 'PURCHASE_REFERENCE'
  if (product.status !== 'ACTIVE' || (purchase ? !product.isPurchasable : !product.isSellable)) return noPrice('NOT_APPLICABLE')
  if (product.hasVariants) return noPrice('VARIANTS')
  if (product.productUnits.length > PRICE_SHEET_REFERENCE_LIMIT || product.priceListItems.length > PRICE_SHEET_REFERENCE_LIMIT) return noPrice('REVIEW')
  const defaults = product.productUnits.filter(row => purchase ? row.isPurchaseUnit && row.isDefaultPurchaseUnit : row.isSalesUnit && row.isDefaultSalesUnit)
  if (defaults.length !== 1) return noPrice('REVIEW')
  const assignment = defaults[0]
  const unit = assignment.unit
  if ((unit.tenantId !== null && unit.tenantId !== tenantId) || unit.ownerKey !== assignment.unitOwnerKey ||
    unit.id !== assignment.unitId || unit.status !== 'ACTIVE' || unit.archivedAt !== null ||
    !isMoneyScale(unit.quantityScale) || assignment.quantityScale !== unit.quantityScale) return noPrice('REVIEW')
  const quantity = 10n ** BigInt(unit.quantityScale)
  const applicable = product.productUnits.filter(row => row.unitId === unit.id && row.unitOwnerKey === unit.ownerKey)
  if (!validPriceQuantity(applicable, null, purchase, quantity, unit.quantityScale, product.allowFractionalQuantity && unit.allowsFractionalQuantity)) return noPrice('REVIEW')
  const request: PriceQuoteRequest = { productId: product.id, productVariantId: null, unitId: unit.id, unitOwnerKey: unit.ownerKey,
    currencyCode: list.currencyCode, quantityScaled: quantity.toString(), quantityScale: unit.quantityScale, at: at.toISOString(),
    legalEntityId: entity, priceListId: list.id, type: list.type }
  const item = product.priceListItems.filter(row => row.priceListId === list.id && row.currencyCode === list.currencyCode && row.unitId === unit.id &&
    row.unitOwnerKey === unit.ownerKey && eligiblePriceTier(row, request, quantity, at)).sort(comparePriceTiers)[0]
  if (!item) return noPrice('MISSING')
  if (!isMoneyScale(item.unitPriceScale) || item.unitPriceScale !== list.unitPriceScale || item.unitPriceScaled < 0n || item.unitPriceScaled > INVENTORY_INT64_MAX ||
    (item.minimumAllowedPriceScaled !== null && item.unitPriceScaled < item.minimumAllowedPriceScaled) ||
    (item.maximumAllowedPriceScaled !== null && item.unitPriceScaled > item.maximumAllowedPriceScaled)) return noPrice('REVIEW')
  return { state: 'CURRENT', amount: item.unitPriceScaled.toString(), scale: item.unitPriceScale, unit: unit.name, taxIncluded: item.taxIncluded }
}


function nextBoundary(at: Date, ...dates: (Date | null | undefined)[]): string | null {
  const times = dates.filter((date): date is Date => date instanceof Date && date.getTime() > at.getTime()).map(date => date.getTime())
  return times.length ? new Date(Math.min(...times)).toISOString() : null
}

function currentSheetItemsWhere(tenantId: string, currencyCode: string, at: Date): Prisma.PriceListItemWhereInput {
  return { tenantId, currencyCode, status: 'ACTIVE', archivedAt: null, effectiveFrom: { lte: at },
    OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: at } }] }
}

async function prepareSheet(tx: Tx, tenantId: string, request: PriceSheetRequest, at: Date) {
  const sale = await tx.priceList.findFirst({ where: { ...listWhere(tenantId, request, at, 'SALE'), id: request.saleListId }, select: listSelect })
  if (!sale) throw new RpcFault('CONFLICT')
  const purchase = request.purchaseListId === null ? null : await tx.priceList.findFirst({
    where: { ...listWhere(tenantId, request, at, 'PURCHASE'), id: request.purchaseListId, currencyCode: sale.currencyCode }, select: listSelect })
  if (request.purchaseListId !== null && !purchase) throw new RpcFault('CONFLICT')
  const saleList = listRecord(sale)
  const purchaseList = purchase ? listRecord(purchase) : null
  const scope = { tenantId, legalEntityId: request.legalEntityId, branchId: request.branchId }
  const term = request.search.trim()
  const category = request.category.trim()
  const productWhere: Prisma.ProductWhereInput = { tenantId, archivedAt: null,
    ...(term ? { OR: [{ normalizedName: { contains: normalizeProductName(term) } }, { code: { contains: normalizeProductCode(normalizeMoneyDigits(term)) } }, { modelName: { contains: term } }] } : {}),
    ...(category ? { category: { tenantId, name: { contains: category } } } : {}) }
  const where: Prisma.ProductWhereInput = { ...productWhere,
    priceListItems: { some: { ...currentSheetItemsWhere(tenantId, sale.currencyCode, at), priceListId: sale.id } } }
  const total = await tx.product.count({ where })
  return { sale, purchase, saleList, purchaseList, scope, productWhere, where, total }
}
type PreparedSheet = Awaited<ReturnType<typeof prepareSheet>>

async function readPage(tx: Tx, tenantId: string, request: PriceSheetRequest, at: Date, prepared: PreparedSheet, schedule: boolean): Promise<PriceSheetResult> {
  const { sale, purchase, saleList, purchaseList, scope, productWhere, where, total } = prepared
  const rows = await tx.product.findMany({ where, orderBy: [{ name: 'asc' }, { code: 'asc' }, { id: 'asc' }],
    skip: (request.page - 1) * request.pageSize, take: request.pageSize,
    select: { id: true, code: true, name: true, modelName: true, status: true, kind: true, hasVariants: true, trackInventory: true,
      isSellable: true, isPurchasable: true, allowFractionalQuantity: true,
      category: { select: { name: true, tenantId: true } }, baseUnit: { select: unitSelect },
      productUnits: { where: { tenantId, productVariantId: null, status: 'ACTIVE', archivedAt: null },
        orderBy: { id: 'asc' }, take: PRICE_SHEET_REFERENCE_LIMIT + 1, select: assignmentSelect },
      priceListItems: { where: { ...currentSheetItemsWhere(tenantId, sale.currencyCode, at),
        priceListId: { in: purchase ? [sale.id, purchase.id] : [sale.id] }, productVariantId: null },
        orderBy: { id: 'asc' }, take: PRICE_SHEET_REFERENCE_LIMIT + 1, select: itemSelect },
      _count: { select: { stockBalances: { where: scope }, stockMovements: { where: scope } } },
      stockBalances: { where: scope, orderBy: { id: 'asc' }, take: OVERVIEW_MAX_BALANCES, select: balanceSelect }
    } })
  const items = rows.map(row => {
    const unit = row.baseUnit && (row.baseUnit.tenantId === null || row.baseUnit.tenantId === tenantId) ? row.baseUnit : null
    const summary = summarizeInventoryProduct(unit?.id ?? null, row._count.stockBalances, row._count.stockMovements, row.stockBalances)
    const stock: SheetStock = row.kind !== 'STOCK_ITEM' || !row.trackInventory ? { state: 'NOT_TRACKED', amount: null, scale: null } :
      summary.state === 'CURRENT' ? { state: 'CURRENT', amount: summary.available, scale: summary.scale } : { state: summary.state, amount: null, scale: null }
    return { id: row.id, code: row.code, name: row.name, category: row.category?.tenantId === tenantId ? row.category.name : null,
      model: row.modelName, stockUnit: unit?.name ?? null, stock,
      sale: sheetPrice(tenantId, request.legalEntityId, at, sale, row), purchase: purchase ? sheetPrice(tenantId, request.legalEntityId, at, purchase, row) : null }
  })

  let refreshAt = nextBoundary(at, sale.effectiveUntil, purchase?.effectiveUntil)
  if (schedule) {
    const candidates: Prisma.PriceListItemWhereInput = { tenantId, currencyCode: sale.currencyCode, status: 'ACTIVE', archivedAt: null,
      product: productWhere, OR: [
        { priceListId: sale.id },
        ...(purchase && rows.length ? [{ priceListId: purchase.id, productVariantId: null, productId: { in: rows.map(row => row.id) } }] : [])
      ] }
    const start = await tx.priceListItem.findFirst({ where: { ...candidates, effectiveFrom: { gt: at } }, orderBy: { effectiveFrom: 'asc' }, select: { effectiveFrom: true } })
    const end = await tx.priceListItem.findFirst({ where: { ...candidates, effectiveUntil: { gt: at } }, orderBy: { effectiveUntil: 'asc' }, select: { effectiveUntil: true } })
    refreshAt = nextBoundary(at, refreshAt ? new Date(refreshAt) : null, start?.effectiveFrom, end?.effectiveUntil)
  }
  return { ...scope, asOf: at.toISOString(), refreshAt, saleList, purchaseList, items, page: request.page, pageSize: request.pageSize, total, totalPages: Math.ceil(total / request.pageSize) }
}

export interface PriceSheetPrintSnapshot {
  readonly businessName: string
  readonly branchName: string
  readonly timeZone: string
  readonly asOf: string
  readonly saleList: PriceSheetList
  readonly purchaseList: PriceSheetList | null
  readonly items: readonly PriceSheetRow[]
}

export type PriceSheetPrintRead = { readonly status: 'LIMIT' | 'EMPTY'; readonly count: number } | { readonly status: 'READY'; readonly snapshot: PriceSheetPrintSnapshot }

export const pricingSheetService = {
  async lists(context: RpcContext, request: PriceSheetOptionsRequest): Promise<PriceSheetOptionsResult> {
    if (!isPriceSheetOptionsRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    const tenantId = await authorizeSheet(context, request, request.kind === 'PURCHASE')
    const db = await connectDatabase()
    const result = await db.$transaction(async tx => {
      await validateScope(tx, tenantId, request)
      const at = new Date()
      const term = request.search.trim()
      const filters: Prisma.PriceListWhereInput = {
        ...(request.currencyCode ? { currencyCode: request.currencyCode } : {}),
        ...(term ? { OR: [{ name: { contains: term } }, { code: { contains: term } }, { currencyCode: { contains: term.toUpperCase() } }] } : {}) }
      const where: Prisma.PriceListWhereInput = { ...listWhere(tenantId, request, at, request.kind), ...filters }
      const upcoming: Prisma.PriceListWhereInput = { ...listWhere(tenantId, request, null, request.kind), ...filters }
      const start = await tx.priceList.findFirst({ where: { ...upcoming, effectiveFrom: { gt: at } }, orderBy: { effectiveFrom: 'asc' }, select: { effectiveFrom: true } })
      const end = await tx.priceList.findFirst({ where: { ...upcoming, effectiveUntil: { gt: at } }, orderBy: { effectiveUntil: 'asc' }, select: { effectiveUntil: true } })
      const total = await tx.priceList.count({ where })
      const rows = await tx.priceList.findMany({ where, select: listSelect,
        orderBy: [{ isDefault: 'desc' }, { name: 'asc' }, { id: 'asc' }], skip: (request.page - 1) * request.pageSize, take: request.pageSize })
      return { tenantId, legalEntityId: request.legalEntityId, branchId: request.branchId, asOf: at.toISOString(), refreshAt: nextBoundary(at, start?.effectiveFrom, end?.effectiveUntil),
        page: request.page, pageSize: request.pageSize, total, totalPages: Math.ceil(total / request.pageSize), items: rows.map(listRecord) }
    }, { isolationLevel: 'Serializable' })
    if (!isPriceSheetOptionsResult(result, request, tenantId)) throw new RpcFault('CONFLICT')
    return result
  },
  async read(context: RpcContext, request: PriceSheetRequest): Promise<PriceSheetResult> {
    if (!isPriceSheetRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    const tenantId = await authorizeSheet(context, request, request.purchaseListId !== null)
    const db = await connectDatabase()
    const result = await db.$transaction(async tx => {
      await validateScope(tx, tenantId, request)
      const at = new Date()
      const prepared = await prepareSheet(tx, tenantId, request, at)
      return readPage(tx, tenantId, request, at, prepared, true)
    }, { isolationLevel: 'Serializable' })
    if (!isPriceSheetResult(result, request, tenantId)) throw new RpcFault('CONFLICT')
    return result
  },
  async printSnapshot(context: RpcContext, request: PriceSheetPrintRequest): Promise<PriceSheetPrintRead> {
    if (!isPriceSheetPrintRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    const tenantId = await authorizeSheet(context, request, request.purchaseListId !== null)
    const db = await connectDatabase()
    const first: PriceSheetRequest = { legalEntityId: request.legalEntityId, branchId: request.branchId, saleListId: request.saleListId, purchaseListId: request.purchaseListId, search: request.search, category: request.category, page: 1, pageSize: PRICE_SHEET_PAGE_SIZE }
    return db.$transaction(async (tx): Promise<PriceSheetPrintRead> => {
      const at = new Date()
      const branch = await tx.branch.findFirst({ where: { tenantId, id: request.branchId, legalEntityId: request.legalEntityId,
        status: 'ACTIVE', archivedAt: null, legalEntity: { status: 'ACTIVE', archivedAt: null } },
        select: { name: true, timeZone: true, legalEntity: { select: { name: true, businessProfile: { select: { displayName: true } } } } } })
      if (!branch) throw new RpcFault('ACCESS_DENIED')
      const prepared = await prepareSheet(tx, tenantId, first, at)
      if (prepared.total > PRICE_SHEET_PRINT_LIMIT) return { status: 'LIMIT', count: prepared.total }
      if (prepared.total === 0) return { status: 'EMPTY', count: 0 }
      const items: PriceSheetRow[] = []
      const ids = new Set<string>()
      for (let page = 1; page <= Math.ceil(prepared.total / first.pageSize); page++) {
        const query = { ...first, page }
        const result = await readPage(tx, tenantId, query, at, prepared, false)
        if (!isPriceSheetResult(result, query, tenantId)) throw new RpcFault('CONFLICT')
        for (const row of result.items) {
          if (ids.has(row.id)) throw new RpcFault('CONFLICT')
          ids.add(row.id)
          items.push(row)
        }
      }
      if (items.length !== prepared.total) throw new RpcFault('CONFLICT')
      return { status: 'READY', snapshot: { businessName: branch.legalEntity.businessProfile?.displayName || branch.legalEntity.name,
        branchName: branch.name, timeZone: branch.timeZone, asOf: at.toISOString(), saleList: prepared.saleList, purchaseList: prepared.purchaseList, items } }
    }, { isolationLevel: 'Serializable', timeout: 30000 })
  }
}
