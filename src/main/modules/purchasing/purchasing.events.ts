// src/main/modules/purchasing/purchasing.events.ts

import type { BusinessEventManifest } from '../../platform/events/business-event-registry'
import { GOODS_RECEIPT_DRAFT_METHODS } from '../../../shared/contracts/goods-receipt-drafts'
import { GOODS_RECEIPT_INSPECTION_METHODS } from '../../../shared/contracts/goods-receipt-inspections'
import { GOODS_RECEIPT_POST_METHODS } from '../../../shared/contracts/goods-receipt-posting'
import { PURCHASE_DIRECT_METHOD } from '../../../shared/contracts/purchase-direct'
import { PURCHASE_INVOICE_METHODS } from '../../../shared/contracts/purchase-invoices'
import { PURCHASE_ORDER_LIFECYCLE_METHODS } from '../../../shared/contracts/purchase-order-lifecycle-requests'
import { PURCHASE_ORDER_METHODS } from '../../../shared/contracts/purchase-orders'
import { PURCHASE_SETTLEMENT_METHODS } from '../../../shared/contracts/purchase-settlement'

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function record(value: unknown, idKey = 'id', status?: string): boolean {
  return object(value) && typeof value[idKey] === 'string' &&
    (value[idKey] as string).length > 0 && typeof value.version === 'number' &&
    Number.isSafeInteger(value.version) && value.version > 0 &&
    typeof value.status === 'string' && value.status.length > 0 &&
    (status === undefined || value.status === status)
}

function strings(value: unknown, keys: readonly string[]): boolean {
  return object(value) && keys.every((key) =>
    typeof value[key] === 'string' && (value[key] as string).length > 0)
}

const manifest: BusinessEventManifest = {
  id: 'purchasing',
  rules: [
    { method: PURCHASE_ORDER_METHODS.CREATE,
      topics: ['purchasing'],
      didCommit: (result) => record(result) },
    { method: PURCHASE_ORDER_METHODS.REPLACE_DRAFT,
      topics: ['purchasing'],
      didCommit: (result) => record(result) },
    { method: PURCHASE_ORDER_LIFECYCLE_METHODS.TRANSITION,
      topics: ['purchasing'],
      didCommit: (result) => record(result) },
    { method: GOODS_RECEIPT_DRAFT_METHODS.CREATE,
      topics: ['purchasing', 'inventory', 'accounting'],
      didCommit: (result) => record(result) },
    { method: GOODS_RECEIPT_POST_METHODS.POST,
      topics: ['purchasing', 'inventory', 'accounting'],
      didCommit: (result) => record(result, 'receiptId', 'POSTED') },
    { method: GOODS_RECEIPT_INSPECTION_METHODS.INSPECT,
      topics: ['purchasing'],
      didCommit: (result) => record(result, 'id', 'PENDING_APPROVAL') },
    { method: PURCHASE_INVOICE_METHODS.CREATE_FROM_RECEIPT,
      topics: ['purchasing'],
      didCommit: (result) => record(result) },
    { method: PURCHASE_INVOICE_METHODS.CONFIRM_LOCAL,
      topics: ['purchasing'],
      didCommit: (result) => record(result) },
    { method: PURCHASE_INVOICE_METHODS.POST,
      topics: ['purchasing', 'accounting', 'parties', 'payments'],
      didCommit: (result) => record(result, 'id', 'POSTED') },
    { method: PURCHASE_SETTLEMENT_METHODS.POST,
      topics: ['purchasing', 'accounting', 'parties', 'payments'],
      didCommit: (result) => strings(result, ['invoiceId', 'paymentId', 'paymentCode', 'journalCode', 'idempotencyKey']) },
    { method: PURCHASE_SETTLEMENT_METHODS.FUND_POST,
      topics: ['accounting', 'payments'],
      didCommit: (result) => strings(result, ['journalId', 'journalCode', 'idempotencyKey']) },
    { method: PURCHASE_INVOICE_METHODS.ACCOUNTING_SETUP,
      topics: ['accounting', 'parties'],
      didCommit: (result) => object(result) && result.applied === true && Array.isArray(result.actions) && result.actions.length > 0 },
    { method: PURCHASE_SETTLEMENT_METHODS.SETUP,
      topics: ['accounting', 'payments'],
      didCommit: (result) => object(result) && result.applied === true && Array.isArray(result.actions) && result.actions.length > 0 },
    { method: PURCHASE_DIRECT_METHOD,
      topics: ['purchasing', 'inventory', 'accounting', 'parties', 'payments'],
      didCommit: (result) => strings(result, ['orderId', 'receiptId', 'invoiceId', 'journalCode']) && object(result) && result.status === 'POSTED' },
  ]
}

export default manifest
