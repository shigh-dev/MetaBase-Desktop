// src\main\modules\sales\sales.orders.reservations.eligibility.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { rescaleStockQuantity } from '../inventory/inventory.balances.projection'
import { inspectSalesLineStock } from './sales.orders.reservations.balances'
import { inspectSalesReservationSource } from './sales.orders.reservations.sources'
import type { SalesOrderReservationReadiness, SalesOrderReservationLineReadiness,
  SalesReservationBlocker } from
  '../../../shared/contracts/sales/sales-orders/sales-order-reservations'
import type { SalesActor } from './sales.permission-definitions'
import { verifySalesScope, verifySalesCustomer } from './sales.orders.eligibility'

type Tx = Prisma.TransactionClient
type Order = Prisma.SalesOrderGetPayload<{ include: { lines: true } }>

export async function inspectSalesReservationReadiness(
  tx: Tx, actor: SalesActor, order: Order, sensitiveRead: boolean
): Promise<SalesOrderReservationReadiness> {
  await verifySalesScope(tx, actor, order.legalEntityId, order.branchId)
  await verifySalesCustomer(tx, actor, order.customerPartyId, sensitiveRead)
  const blockers: SalesReservationBlocker[] = [...await inspectSalesReservationSource(tx, actor, order)]
  const warehouseIds=[...new Set(order.lines.flatMap(line=>{const id=line.warehouseId??order.fulfillmentWarehouseId;return id?[id]:[]}))]
  const warehouses=await tx.warehouse.findMany({where:{tenantId:actor.tenantId,legalEntityId:order.legalEntityId,branchId:order.branchId,id:{in:warehouseIds}},select:{id:true,status:true,allowShipping:true,allowSalesFulfillment:true,allowReservations:true,requireLocationTracking:true,requireBinTracking:true,isQuarantineWarehouse:true,isVirtualWarehouse:true}})
  const byWarehouse=new Map(warehouses.map(row=>[row.id,row]))
  const lines: SalesOrderReservationLineReadiness[] = []
  for (const line of [...order.lines].sort((a, b) => a.lineNumber - b.lineNumber)) {
    const issues: SalesReservationBlocker[] = []
    const warehouseId=line.warehouseId??order.fulfillmentWarehouseId
    const warehouse=warehouseId?byWarehouse.get(warehouseId):undefined
    if(!warehouse||warehouse.status!=='ACTIVE'||!warehouse.allowShipping||!warehouse.allowSalesFulfillment||!warehouse.allowReservations||warehouse.isQuarantineWarehouse||warehouse.isVirtualWarehouse)issues.push('WAREHOUSE_UNAVAILABLE')
    if(warehouse?.requireLocationTracking||warehouse?.requireBinTracking)issues.push('WAREHOUSE_REQUIRES_LOCATIONS')
    if (!line.isStockItem || !line.requiresStockReservation || !line.requiresDelivery) {
      issues.push('NON_STOCK_LINE')
    }
    if (line.requiresLotTracking || line.requiresSerialTracking ||
      line.requiresExpiryCheck || line.preferredLotId || line.preferredSerialNumberId) {
      issues.push('TRACKING_NOT_SUPPORTED')
    }
    if ((line.status !== 'CONFIRMED' && line.status !== 'PARTIALLY_RESERVED') ||
      line.confirmedQuantityScaled === null || line.confirmedBaseQuantityScaled === null ||
      line.confirmedQuantityScaled <= 0n ||
      line.confirmedQuantityScaled !== line.orderedQuantityScaled ||
      line.confirmedBaseQuantityScaled !== line.orderedBaseQuantityScaled ||
      line.quantityScale < 0 || line.quantityScale > 18 ||
      line.orderedQuantityScaled <= 0n || line.reservedQuantityScaled < 0n ||
      line.allocatedQuantityScaled < 0n || line.deliveredQuantityScaled !== 0n ||
      line.invoicedQuantityScaled !== 0n || line.cancelledQuantityScaled !== 0n) {
      issues.push('INVALID_LINE_QUANTITY')
    }
    const [reservations, allocations] = await Promise.all([
      tx.stockReservation.findMany({ where: {
        tenantId: actor.tenantId, legalEntityId: order.legalEntityId,
        branchId: order.branchId, warehouseId: warehouseId ?? undefined,
        sourceType: 'SALES_ORDER', sourceDocumentId: order.id, sourceLineKey: line.lineKey,
        status: { in: ['ACTIVE', 'PARTIALLY_FULFILLED'] }
      }, take: 101, select: { productId: true, productVariantId: true, unitId: true,
        quantityScale: true, reservedQuantityScaled: true,
        fulfilledQuantityScaled: true, releasedQuantityScaled: true,
        storageLocationId: true, storageBinId: true, lotId: true, serialNumberId: true,
        salesOrderLineId: true } }),
      tx.stockAllocation.findMany({ where: {
        tenantId: actor.tenantId, legalEntityId: order.legalEntityId,
        branchId: order.branchId, warehouseId: warehouseId ?? undefined,
        sourceType: 'SALES_ORDER_LINE', sourceDocumentId: order.id, sourceLineKey: line.lineKey,
        status: { in: ['PENDING', 'RESERVED', 'COMMITTED', 'PARTIALLY_FULFILLED'] }
      }, take: 101, select: { productId: true, productVariantId: true, unitId: true,
        quantityScale: true, quantityScaled: true, fulfilledQuantityScaled: true,
        releasedQuantityScaled: true, storageLocationId: true, storageBinId: true,
        lotId: true, serialNumberId: true } })
    ])
    if (reservations.length > 100 || allocations.length > 100) throw new RpcFault('CONFLICT')
    let alreadyReserved = 0n
    let alreadyAllocated = 0n
    for (const row of reservations) {
      if (row.productId !== line.productId || row.productVariantId !== line.productVariantId ||
        row.unitId !== line.unitId || row.salesOrderLineId !== line.id ||
        row.storageLocationId || row.storageBinId || row.lotId || row.serialNumberId) {
        issues.push('RESERVATION_SOURCE_MISMATCH')
      }
      const remaining = row.reservedQuantityScaled - row.fulfilledQuantityScaled -
        row.releasedQuantityScaled
      if (remaining < 0n) throw new RpcFault('CONFLICT')
      alreadyReserved += rescaleStockQuantity(remaining, row.quantityScale, line.quantityScale)
    }
    for (const row of allocations) {
      if (row.productId !== line.productId || row.productVariantId !== line.productVariantId ||
        row.unitId !== line.unitId || row.storageLocationId || row.storageBinId ||
        row.lotId || row.serialNumberId) issues.push('ALLOCATION_SOURCE_MISMATCH')
      const remaining = row.quantityScaled - row.fulfilledQuantityScaled - row.releasedQuantityScaled
      if (remaining < 0n) throw new RpcFault('CONFLICT')
      alreadyAllocated += rescaleStockQuantity(remaining, row.quantityScale, line.quantityScale)
    }
    if (alreadyReserved !== line.reservedQuantityScaled ||
      alreadyAllocated !== line.allocatedQuantityScaled) {
      issues.push('RESERVATION_SOURCE_MISMATCH')
    }
    const remaining = line.orderedQuantityScaled - alreadyReserved - alreadyAllocated
    if (remaining < 0n) issues.push('RESERVATION_EXCEEDS_ORDER')
    let available: bigint | null = null
    if (warehouseId && !issues.includes('TRACKING_NOT_SUPPORTED') &&
      warehouse && !warehouse.requireLocationTracking && !warehouse.requireBinTracking) {
      const stock = await inspectSalesLineStock(tx, {
        tenantId: actor.tenantId, legalEntityId: order.legalEntityId,
        branchId: order.branchId, warehouseId,
        productId: line.productId, productVariantId: line.productVariantId,
        unitId: line.unitId
      }, line.quantityScale, remaining > 0n ? remaining : 0n)
      available = stock.available
      issues.push(...stock.blockers)
    }
    lines.push({ lineId: line.id, lineKey: line.lineKey,
      productId: line.productId, productVariantId: line.productVariantId,
      currencyCode: line.currencyCode, quantityScale: line.quantityScale,
      requestedQuantityScaled: line.orderedQuantityScaled.toString(),
      alreadyReservedQuantityScaled: alreadyReserved.toString(),
      alreadyAllocatedQuantityScaled: alreadyAllocated.toString(),
      stillNeededQuantityScaled: remaining > 0n ? remaining.toString() : '0',
      availableQuantityScaled: available?.toString() ?? null,
      ready: issues.length === 0, blockers: [...new Set(issues)] })
    blockers.push(...issues)
  }
  const groups = new Map<string, { scale: number; required: bigint;
    available: bigint | null; indices: number[] }>()
  for (const [index, line] of lines.entries()) {
    const key = [order.lines.find(item=>item.id===line.lineId)?.warehouseId??order.fulfillmentWarehouseId??'', line.productId,
      line.productVariantId, order.lines.find((item) => item.id === line.lineId)?.unitId ?? '']
      .join(':')
    const group = groups.get(key)
    const required = BigInt(line.stillNeededQuantityScaled)
    const available = line.availableQuantityScaled === null ? null :
      BigInt(line.availableQuantityScaled)
    if (!group) {
      groups.set(key, { scale: line.quantityScale, required,
        available, indices: [index] })
    } else {
      if (group.scale !== line.quantityScale ||
        (available !== null && group.available !== null && available !== group.available)) {
        for (const i of [...group.indices, index]) {
          const updated = [...new Set([...lines[i].blockers, 'INVALID_LINE_QUANTITY' as const])]
          lines[i] = { ...lines[i], ready: false, blockers: updated }
        }
        blockers.push('INVALID_LINE_QUANTITY')
      } else {
        group.required += required
        group.indices.push(index)
      }
    }
  }
  for (const group of groups.values()) {
    if (group.available !== null && group.required > group.available) {
      blockers.push('INSUFFICIENT_AVAILABLE_STOCK')
      for (const index of group.indices) {
        const updated = [...new Set([...lines[index].blockers,
          'INSUFFICIENT_AVAILABLE_STOCK' as const])]
        lines[index] = { ...lines[index], ready: false, blockers: updated }
      }
    }
  }
  return { legalEntityId: order.legalEntityId, branchId: order.branchId,
    orderId: order.id, orderVersion: order.version, orderStatus: order.status,
    warehouseId: order.fulfillmentWarehouseId, isPreviewOnly: true,
    canReserveNow: false, lines, blockers: [...new Set(blockers)] }
}
