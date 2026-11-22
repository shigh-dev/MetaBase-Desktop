// src\main\modules\payments\payments.cash.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizePos, POS_PERMISSIONS } from '../pos/pos.access'
import { isPaymentCashSessionRequest, isPaymentCashExposureRequest } from
  '../../../shared/contracts/payments/cash-reconciliation'
import type { PaymentCashSessionRequest, PaymentCashSessionPreview,
  PaymentCashExposureRequest, PaymentCashExposure } from
  '../../../shared/contracts/payments/cash-reconciliation'
import { authorizePayment, PAYMENTS_PERMISSIONS } from './payments.access'
import { readPaymentCashSession, readNonPosCashExposure } from './payments.cash.integrity'
import { paymentFailure } from './payments.methods.service'
export const paymentCashService = {
  async sessionPreview(context: RpcContext, input: PaymentCashSessionRequest):
    Promise<PaymentCashSessionPreview> {
    if (!isPaymentCashSessionRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    await authorizePayment(context, PAYMENTS_PERMISSIONS.CASH_VIEW,
      input.legalEntityId, input.branchId)
    const posActor = await authorizePos(context, POS_PERMISSIONS.CASH_VIEW,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    try {
      return await db.$transaction(tx => readPaymentCashSession(tx, posActor, input),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return paymentFailure(error) }
  },
  async nonPosExposure(context: RpcContext, input: PaymentCashExposureRequest):
    Promise<PaymentCashExposure> {
    if (!isPaymentCashExposureRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePayment(context, PAYMENTS_PERMISSIONS.CASH_VIEW,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    try {
      return await db.$transaction(tx => readNonPosCashExposure(tx, actor.tenantId, input),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return paymentFailure(error) }
  }
}
