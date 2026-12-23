// src/main/modules/payments/payments.events.ts

import type { BusinessEventManifest } from '../../platform/events/business-event-registry'
import { PARTY_SETTLEMENT_METHODS } from '../../../shared/contracts/payments/party-settlements'
import { CUSTOMER_DEBT_METHODS } from '../../../shared/contracts/payments/customer-debts'
import { PAYMENT_ALLOCATION_METHODS } from '../../../shared/contracts/payments/payment-allocations'
import { PAYMENT_DISBURSEMENT_METHODS } from '../../../shared/contracts/payments/payment-disbursements'
import { PAYMENT_LIFECYCLE_METHODS } from '../../../shared/contracts/payments/payment-lifecycle'
import { PAYMENT_METHOD_METHODS } from '../../../shared/contracts/payments/payment-methods'
import { PAYMENT_RECEIPT_METHODS } from '../../../shared/contracts/payments/payment-receipts'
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

const manifest: BusinessEventManifest = {
  id: 'payments',
  rules: [
    {method:PARTY_SETTLEMENT_METHODS.POST,topics:['parties','payments','accounting','sales','purchasing'],didCommit:result=>record(result)},
    {method:PARTY_SETTLEMENT_METHODS.REVERSE,topics:['parties','payments','accounting','sales','purchasing'],didCommit:result=>record(result)},
    { method: PAYMENT_RECEIPT_METHODS.CREATE_DRAFT,
      topics: ['payments'],
      didCommit: (result) => record(result) },
    { method: PAYMENT_DISBURSEMENT_METHODS.CREATE_DRAFT,
      topics: ['payments'],
      didCommit: (result) => record(result) },
    { method: PAYMENT_ALLOCATION_METHODS.CREATE_DRAFT,
      topics: ['payments'],
      didCommit: (result) => record(result) },
    { method: CUSTOMER_DEBT_METHODS.POST,
      topics: ['sales','payments','accounting','parties'],
      didCommit: (result) => object(result) && typeof result.id === 'string' },
    { method: PAYMENT_METHOD_METHODS.CREATE,
      topics: ['payments'],
      didCommit: (result) => record(result) },
    { method: PAYMENT_METHOD_METHODS.STATUS,
      topics: ['payments'],
      didCommit: (result) => record(result) },
    { method: PAYMENT_LIFECYCLE_METHODS.CANCEL_DRAFT,
      topics: ['payments'],
      didCommit: (result) => record(result, 'paymentId', 'CANCELLED') },
  ]
}

export default manifest
