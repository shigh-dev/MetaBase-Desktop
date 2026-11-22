// src\main\modules\pos\pos.checkout.pricing.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { PosActor } from './pos.access'
import { requirePosCashSession } from './pos.cash.ledger'
import { requirePosReferences } from './pos.terminals.service'
import { verifySalesCustomer } from '../sales/sales.orders.eligibility'
import { resolveSalesOrderLine } from '../sales/sales.orders.pricing'
import type { ResolvedSalesOrderLine } from '../sales/sales.policies'
import type { PosCheckoutPreviewRequest, PosCheckoutPreview } from
  '../../../shared/contracts/pos/pos-checkout'

export async function resolvePosCheckout(tx: Prisma.TransactionClient,
  actor: PosActor, input: PosCheckoutPreviewRequest): Promise<{
    readonly preview: PosCheckoutPreview
    readonly priced: readonly ResolvedSalesOrderLine[]
    readonly customer: { readonly code: string; readonly displayName: string }
  }> {
  const { session, terminal, currencyCode } = await requirePosCashSession(tx, actor, input)
  if (session.status !== 'OPEN' || terminal.status !== 'ACTIVE' ||
    terminal.deviceId !== actor.deviceId || session.cashierUserId !== actor.userId ||
    session.isOfflineSession || !terminal.defaultWarehouseId || !terminal.defaultPriceListId ||
    terminal.allowsPriceOverride || terminal.allowsManualDiscount || terminal.allowsCreditSales ||
    terminal.isOfflineEnabled || (currencyCode !== 'AFN' && currencyCode !== 'USD')) {
    throw new RpcFault('CONFLICT')
  }
  await requirePosReferences(tx, actor, {
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    defaultWarehouseId: terminal.defaultWarehouseId, defaultCurrencyCode: currencyCode,
    defaultPriceListId: terminal.defaultPriceListId
  })
  const customer = await verifySalesCustomer(tx, actor, input.customerPartyId, true)
  const priced: ResolvedSalesOrderLine[] = []
  const at = new Date()
  for (const line of input.lines) {
    const resolved = await resolveSalesOrderLine(tx, actor, {
      ...line, currencyCode, priceListId: terminal.defaultPriceListId
    }, input.legalEntityId, at)
    if (resolved.priceListId !== terminal.defaultPriceListId ||
      resolved.grossAmountMinor < 0n ||
      resolved.requiresLotTracking || resolved.requiresSerialTracking ||
      resolved.requiresExpiryCheck) throw new RpcFault('CONFLICT')
    priced.push(resolved)
  }
  const total = priced.reduce((sum, row) => sum + row.grossAmountMinor, 0n)
  if (total < 0n || total > 9223372036854775807n) throw new RpcFault('CONFLICT')
  return { customer, priced, preview: {
    posSessionId: session.id, currencyCode,
    warehouseId: terminal.defaultWarehouseId,
    lines: priced.map(row => ({
      lineKey: row.input.lineKey, productId: row.input.productId,
      productVariantId: row.input.productVariantId, unitId: row.input.unitId,
      currencyCode, orderedQuantityScaled: row.input.orderedQuantityScaled,
      orderedBaseQuantityScaled: row.orderedBaseQuantityScaled.toString(),
      unitPriceScaled: row.unitPriceScaled.toString(), unitPriceScale: row.unitPriceScale,
      grossAmountMinor: row.grossAmountMinor.toString(), priceListItemId: row.priceListItemId
    })), grossAmountMinor: total.toString(), taxFinalized: false,
    paymentSettlementEnabled: false, stockPostingEnabled: false,
    blockers: ['POS_TAX_FINALIZATION_PENDING', 'POS_PAYMENT_SETTLEMENT_PENDING',
      'POS_STOCK_POSTING_PENDING', 'POS_APPROVAL_WORKFLOW_PENDING']
  } }
}
