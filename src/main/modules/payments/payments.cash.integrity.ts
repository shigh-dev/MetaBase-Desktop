// src\main\modules\payments\payments.cash.integrity.ts
import { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { PaymentCashExposureRequest, PaymentCashExposure } from
  '../../../shared/contracts/payments/cash-reconciliation'
type Tx = Prisma.TransactionClient
const MAX = 9223372036854775807n
export async function readNonPosCashExposure(tx: Tx, tenantId: string,
  input: PaymentCashExposureRequest): Promise<PaymentCashExposure> {
  const currency = await tx.currency.findFirst({ where: {
    code: input.currencyCode, status: 'ACTIVE'
  }, select: { code: true } })
  if (!currency) throw new RpcFault('INVALID_REQUEST')
  const where = { tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, currencyCode: input.currencyCode,
    posSessionId: null, posTerminalId: null }
  const methods = await tx.paymentMethod.findMany({ where: {
    tenantId, type: 'CASH', isCashEquivalent: true,
    requiresCashDrawer: false, requiresPosSession: false
  }, select: { id: true }, take: 10001 })
  if (methods.length > 10000) throw new RpcFault('CONFLICT')
  const ids = methods.map(m => m.id)
  if (ids.length === 0) return { currencyCode: input.currencyCode,
    nonPosDraftCount: 0, nonPosPostedRecordCount: 0,
    nonPosPostedReceiptRecordsMinor: '0', nonPosPostedDisbursementRecordsMinor: '0',
    physicalCashBalanceKnown: false, journalPostingVerified: false,
    financialPostingPerformed: false,
    blockers: ['NO_PHYSICAL_CASH_ACCOUNT_MODEL', 'CASH_POSTING_NOT_VERIFIED'] }
  const rows = await tx.payment.findMany({ where: { ...where,
    paymentMethodId: { in: ids }, status: { in: ['DRAFT', 'POSTED'] }
  }, select: { status: true, direction: true, amountMinor: true,
    postedAt: true, source: true }, take: 10001 })
  if (rows.length > 10000) throw new RpcFault('CONFLICT')
  let receipts = 0n
  let disbursements = 0n
  let drafts = 0
  let posted = 0
  for (const row of rows) {
    if (row.amountMinor <= 0n || row.amountMinor > MAX || row.source === 'POS') {
      throw new RpcFault('CONFLICT')
    }
    if (row.status === 'DRAFT') {
      if (row.postedAt) throw new RpcFault('CONFLICT')
      drafts += 1
      continue
    }
    if (!row.postedAt) throw new RpcFault('CONFLICT')
    posted += 1
    if (row.direction === 'RECEIPT') receipts += row.amountMinor
    else disbursements += row.amountMinor
    if (receipts > MAX || disbursements > MAX) throw new RpcFault('CONFLICT')
  }
  return { currencyCode: input.currencyCode, nonPosDraftCount: drafts,
    nonPosPostedRecordCount: posted,
    nonPosPostedReceiptRecordsMinor: receipts.toString(),
    nonPosPostedDisbursementRecordsMinor: disbursements.toString(),
    physicalCashBalanceKnown: false, journalPostingVerified: false,
    financialPostingPerformed: false,
    blockers: ['NO_PHYSICAL_CASH_ACCOUNT_MODEL', 'CASH_POSTING_NOT_VERIFIED'] }
}
