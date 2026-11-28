// src/main/modules/pricing/pricing.changes.service.ts

import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'

import { isPriceChangeListRequest } from '../../../shared/contracts/pricing'
import type { PriceChangeListRequest } from '../../../shared/contracts/pricing'

import type {
  PriceHistoryRecord,
  PriceHistoryResult
} from '../../../shared/contracts/price-workbench'

import { authorizePricingOperation, PRICING_PERMISSIONS } from './pricing.permissions'

function invalid(): never {
  throw new RpcFault('INVALID_PAYLOAD')
}

function missing(): never {
  throw new RpcFault('INVALID_REQUEST')
}

const historyInclude = {
  priceListItem: {
    select: {
      priceList: {
        select: {
          name: true,
          code: true
        }
      }
    }
  },
  unit: {
    select: {
      name: true
    }
  },
  variant: {
    select: {
      name: true,
      displayName: true,
      variantKey: true
    }
  }
} as const satisfies Prisma.PriceChangeInclude

class PricingChangesService {
  async list(context: RpcContext, request: PriceChangeListRequest): Promise<PriceHistoryResult> {
    if (!isPriceChangeListRequest(request)) invalid()

    if (context.principal.kind !== 'session') {
      throw new RpcFault('ACCESS_DENIED')
    }

    const tenantId = context.principal.tenantId
    const db = await connectDatabase()

    if (request.priceListItemId) {
      const item = await db.priceListItem.findFirst({
        where: {
          tenantId,
          id: request.priceListItemId
        },
        select: {
          productId: true,
          priceList: {
            select: {
              legalEntityId: true
            }
          }
        }
      })

      if (!item || (request.productId && item.productId !== request.productId)) missing()

      await authorizePricingOperation(
        context,
        PRICING_PERMISSIONS.CHANGES_VIEW,
        item.priceList.legalEntityId
      )
    } else {
      await authorizePricingOperation(context, PRICING_PERMISSIONS.CHANGES_VIEW)
    }

    const where: Prisma.PriceChangeWhereInput = {
      tenantId,

      ...(request.productId ? { productId: request.productId } : {}),

      ...(request.priceListItemId ? { priceListItemId: request.priceListItemId } : {})
    }

    const [rows, total] = await db.$transaction([
      db.priceChange.findMany({
        where,
        include: historyInclude,

        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],

        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),

      db.priceChange.count({ where })
    ])

    const items: PriceHistoryRecord[] = rows.map((row) => ({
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
      reasonDetail: row.reasonDetail,

      priceListName: row.priceListItem?.priceList.name ?? null,

      priceListCode: row.priceListItem?.priceList.code ?? null,

      unitName: row.unit.name,

      variantName: row.variant?.displayName ?? row.variant?.name ?? row.variant?.variantKey ?? null
    }))

    return {
      items,
      total,
      page: request.page,
      pageSize: request.pageSize
    }
  }
}

export const pricingChangesService = new PricingChangesService()
