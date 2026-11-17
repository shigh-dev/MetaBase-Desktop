// src/main/modules/pricing/pricing.changes.service.ts
// Read-only, tenant-isolated PriceChange audit history. Events are never mutated.

import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isPriceChangeListRequest } from '../../../shared/contracts/pricing'
import type {
  PriceChangeListRequest,
  PriceChangeListResult,
  PriceChangeRecord
} from '../../../shared/contracts/pricing'
import { authorizePricingOperation, PRICING_PERMISSIONS } from './pricing.permissions'

function invalid(): never {
  throw new RpcFault('INVALID_PAYLOAD')
}

function missing(): never {
  throw new RpcFault('INVALID_REQUEST')
}

class PricingChangesService {
  async list(
    context: RpcContext,
    request: PriceChangeListRequest
  ): Promise<PriceChangeListResult> {
    if (!isPriceChangeListRequest(request)) invalid()
    if (context.principal.kind !== 'session') {
      throw new RpcFault('ACCESS_DENIED')
    }

    const tenantId = context.principal.tenantId
    const db = await connectDatabase()

    if (request.priceListItemId) {
      // Resolve a tenant-owned item before checking its specific legal-entity scope.
      const item = await db.priceListItem.findFirst({
        where: { tenantId, id: request.priceListItemId },
        select: {
          productId: true,
          priceList: { select: { legalEntityId: true } }
        }
      })
      if (!item || (request.productId && request.productId !== item.productId)) {
        missing()
      }
      await authorizePricingOperation(
        context,
        PRICING_PERMISSIONS.CHANGES_VIEW,
        item.priceList.legalEntityId
      )
    } else {
      // Cross-list product history requires a tenant-wide permission.
      await authorizePricingOperation(context, PRICING_PERMISSIONS.CHANGES_VIEW)
    }

    const where: Prisma.PriceChangeWhereInput = {
      tenantId,
      ...(request.productId ? { productId: request.productId } : {}),
      ...(request.priceListItemId
        ? { priceListItemId: request.priceListItemId }
        : {})
    }

    const [rows, total] = await Promise.all([
      db.priceChange.findMany({
        where,
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),
      db.priceChange.count({ where })
    ])

    const items: PriceChangeRecord[] = rows.map((row) => ({
      id: row.id,
      eventId: row.eventId,
      tenantId: row.tenantId,
      priceListItemId: row.priceListItemId,
      branchPriceId: row.branchPriceId,
      productId: row.productId,
      productVariantId: row.productVariantId,
      currencyCode: row.currencyCode,
      source: row.source,
      changeType: row.changeType,
      reason: row.reason,
      oldUnitPriceScaled: row.oldUnitPriceScaled?.toString() ?? null,
      newUnitPriceScaled: row.newUnitPriceScaled?.toString() ?? null,
      unitPriceScale: row.unitPriceScale,
      oldStatus: row.oldStatus,
      newStatus: row.newStatus,
      effectiveAt: row.effectiveAt.toISOString(),
      occurredAt: row.occurredAt.toISOString(),
      actorUserId: row.actorUserId,
      reasonDetail: row.reasonDetail
    }))

    return { items, total, page: request.page, pageSize: request.pageSize }
  }
}

export const pricingChangesService = new PricingChangesService()
