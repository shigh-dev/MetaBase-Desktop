// src/main/modules/sales/sales.events.ts

import type { BusinessEventManifest } from '../../platform/events/business-event-registry'
import { SALES_DELIVERY_METHODS } from '../../../shared/contracts/sales/sales-deliveries/sales-deliveries'
import { SALES_DELIVERY_POSTING_METHODS } from '../../../shared/contracts/sales/sales-deliveries/sales-delivery-posting'
import { SALES_DIRECT_METHODS } from '../../../shared/contracts/sales/sales-direct'
import { SALES_ACCOUNTING_SETUP_METHODS } from '../../../shared/contracts/sales/sales-invoices/sales-accounting-setup'
import { SALES_INVOICE_READINESS_METHODS } from '../../../shared/contracts/sales/sales-invoices/sales-invoice-readiness'
import { SALES_INVOICE_METHODS } from '../../../shared/contracts/sales/sales-invoices/sales-invoices'
import { SALES_SETTLEMENT_METHODS } from '../../../shared/contracts/sales/sales-invoices/sales-settlement'
import { SALES_SETTLEMENT_SETUP_METHODS } from '../../../shared/contracts/sales/sales-invoices/sales-settlement-setup'
import { SALES_ORDER_METHODS } from '../../../shared/contracts/sales/sales-orders'
import { SALES_ORDER_LIFECYCLE_METHODS } from '../../../shared/contracts/sales/sales-orders/sales-order-lifecycle'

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
  id: 'sales',
  rules: [
    { method: SALES_ORDER_METHODS.CREATE,
      topics: ['sales'],
      didCommit: (result) => record(result) },
    { method: SALES_ORDER_METHODS.REPLACE_DRAFT,
      topics: ['sales'],
      didCommit: (result) => record(result) },
    { method: SALES_ORDER_LIFECYCLE_METHODS.CANCEL_DRAFT,
      topics: ['sales'],
      didCommit: (result) => record(result) },
    { method: SALES_ORDER_LIFECYCLE_METHODS.CONFIRM_LOCAL,
      topics: ['sales'],
      didCommit: (result) => record(result) },
    { method: SALES_DELIVERY_METHODS.CREATE_DRAFT,
      topics: ['sales'],
      didCommit: (result) => record(result) },
    { method: SALES_DELIVERY_POSTING_METHODS.POST,
      topics: ['sales', 'inventory', 'accounting'],
      didCommit: (result) => record(result, 'deliveryId', 'POSTED') },
    { method: SALES_INVOICE_METHODS.CREATE_DRAFT,
      topics: ['sales'],
      didCommit: (result) => record(result) },
    { method: SALES_INVOICE_READINESS_METHODS.APPROVE_LOCAL,
      topics: ['sales'],
      didCommit: (result) => record(result, 'id', 'APPROVED') },
    { method: SALES_INVOICE_READINESS_METHODS.POST,
      topics: ['sales', 'accounting', 'parties', 'payments'],
      didCommit: (result) => record(result, 'id', 'POSTED') },
    { method: SALES_SETTLEMENT_METHODS.POST,
      topics: ['sales', 'payments', 'accounting', 'parties'],
      didCommit: (result) => strings(result, ['invoiceId', 'paymentId', 'paymentCode', 'journalCode', 'idempotencyKey']) },
    { method: SALES_DIRECT_METHODS.EXECUTE,
      topics: ['sales', 'inventory', 'payments', 'accounting', 'parties'],
      didCommit: (result) => strings(result, ['orderId', 'deliveryId', 'invoiceId', 'journalCode', 'idempotencyKey']) },
    { method: SALES_ACCOUNTING_SETUP_METHODS.APPLY,
      topics: ['accounting', 'parties'],
      didCommit: (result) => object(result) && result.status === 'APPLIED' && Array.isArray(result.actions) && result.actions.length > 0 },
    { method: SALES_SETTLEMENT_SETUP_METHODS.APPLY,
      topics: ['accounting', 'payments'],
      didCommit: (result) => object(result) && result.status === 'APPLIED' && Array.isArray(result.actions) && result.actions.length > 0 },
  ]
}

export default manifest
