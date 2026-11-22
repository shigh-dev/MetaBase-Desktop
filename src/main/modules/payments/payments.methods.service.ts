// src\main\modules\payments\payments.methods.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isPaymentMethodListRequest, isPaymentMethodIdRequest,
  isPaymentMethodCreateRequest, isPaymentMethodStatusRequest
} from '../../../shared/contracts/payments/payment-methods'
import type { PaymentMethodListRequest, PaymentMethodIdRequest,
  PaymentMethodCreateRequest, PaymentMethodStatusRequest, PaymentMethodRecord,
  PaymentMethodListResult } from '../../../shared/contracts/payments/payment-methods'
import { PAYMENTS_PERMISSIONS, authorizePayment, authorizePaymentMethodManage,
  requirePaymentsActiveDevice } from './payments.access'
import { appendPaymentAudit } from './payments.audit'
const selected = { id: true, code: true, name: true, type: true, status: true,
  allowReceipts: true, allowDisbursements: true, allowRefunds: true,
  requiresBankAccount: true, requiresClearance: true, isSystemProtected: true,
  version: true, createdAt: true, updatedAt: true
} as const satisfies Prisma.PaymentMethodSelect
type Row = Prisma.PaymentMethodGetPayload<{ select: typeof selected }>
const view = (r: Row): PaymentMethodRecord => ({ ...r,
  createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() })
export function paymentFailure(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002' || error.code === 'P2034') throw new RpcFault('CONFLICT')
    if (error.code === 'P2003' || error.code === 'P2025') throw new RpcFault('INVALID_REQUEST')
  }
  throw error
}
const allowed: Readonly<Record<string, readonly string[]>> = {
  ACTIVE: ['SUSPENDED', 'DISABLED'], SUSPENDED: ['ACTIVE', 'DISABLED'],
  DISABLED: [], ARCHIVED: []
}
export const paymentMethodsService = {
  async list(context: RpcContext, input: PaymentMethodListRequest): Promise<PaymentMethodListResult> {
    if (!isPaymentMethodListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePayment(context, PAYMENTS_PERMISSIONS.METHODS_VIEW,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    const where = { tenantId: actor.tenantId, ...(input.status ? { status: input.status } : {}) }
    const [total, items] = await Promise.all([
      db.paymentMethod.count({ where }), db.paymentMethod.findMany({ where, select: selected,
        orderBy: [{ code: 'asc' }, { id: 'asc' }],
        take: input.pageSize, skip: (input.page - 1) * input.pageSize })
    ])
    return { items: items.map(view), total, page: input.page, pageSize: input.pageSize }
  },
  async get(context: RpcContext, input: PaymentMethodIdRequest): Promise<PaymentMethodRecord | null> {
    if (!isPaymentMethodIdRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePayment(context, PAYMENTS_PERMISSIONS.METHODS_VIEW,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    const row = await db.paymentMethod.findFirst({ where: {
      tenantId: actor.tenantId, id: input.methodId }, select: selected })
    return row ? view(row) : null
  },
  async create(context: RpcContext, input: PaymentMethodCreateRequest): Promise<PaymentMethodRecord> {
    if (!isPaymentMethodCreateRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePaymentMethodManage(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async tx => {
        await requirePaymentsActiveDevice(tx, actor, input.legalEntityId, input.branchId)
        const cash = input.type === 'CASH'
        const row = await tx.paymentMethod.create({ data: {
          tenantId: actor.tenantId, code: input.code,
          name: input.name.normalize('NFKC').trim(),
          normalizedName: input.name.normalize('NFKC').trim().toLowerCase(),
          type: input.type, status: cash ? 'ACTIVE' : 'SUSPENDED',
          isDefault: false, isSystemProtected: false,
          allowReceipts: true, allowDisbursements: true, allowRefunds: true,
          allowOfflineCapture: false, allowPartialPayment: true,
          requiresBankAccount: !cash, requiresExternalConfirmation: !cash,
          requiresClearance: !cash, requiresReferenceNumber: !cash,
          requiresApproval: false, requiresCashDrawer: false,
          requiresPosSession: false, isCashEquivalent: cash, isElectronic: !cash,
          integrationKey: null, integrationSettings: Prisma.DbNull,
          createdById: actor.userId, updatedById: actor.userId,
          originDeviceId: actor.deviceId,
          ...(cash ? { activatedAt: new Date() } : { suspendedAt: new Date() })
        }, select: selected })
        await appendPaymentAudit(tx, actor, { legalEntityId: input.legalEntityId,
          branchId: input.branchId, actionCode: 'PAYMENT_METHOD_CREATE',
          resourceType: 'PAYMENT_METHOD', resourceId: row.id, beforeVersion: null,
          beforeStatus: null, afterVersion: row.version, afterStatus: row.status,
          fields: ['code', 'name', 'type', 'status', 'requiresBankAccount'] })
        return view(row)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return paymentFailure(error) }
  },
  async status(context: RpcContext, input: PaymentMethodStatusRequest): Promise<PaymentMethodRecord> {
    if (!isPaymentMethodStatusRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePaymentMethodManage(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async tx => {
        await requirePaymentsActiveDevice(tx, actor, input.legalEntityId, input.branchId)
        const before = await tx.paymentMethod.findFirst({ where: {
          tenantId: actor.tenantId, id: input.methodId },
          select: { version: true, status: true, isSystemProtected: true, type: true } })
        if (!before || before.version !== input.version || before.isSystemProtected ||
          !allowed[before.status]?.includes(input.status) ||
          (input.status === 'ACTIVE' && before.type !== 'CASH')) throw new RpcFault('CONFLICT')
        const updated = await tx.paymentMethod.updateMany({ where: {
          tenantId: actor.tenantId, id: input.methodId, version: input.version,
          status: before.status, isSystemProtected: false
        }, data: { status: input.status, version: { increment: 1 },
          updatedById: actor.userId,
          ...(input.status === 'SUSPENDED' ? { suspendedAt: new Date() } : {}),
          ...(input.status === 'ACTIVE' ? { activatedAt: new Date() } : {}),
          ...(input.status === 'DISABLED' ? { disabledAt: new Date() } : {}) } })
        if (updated.count !== 1) throw new RpcFault('CONFLICT')
        const row = await tx.paymentMethod.findFirst({ where: {
          tenantId: actor.tenantId, id: input.methodId }, select: selected })
        if (!row) throw new RpcFault('CONFLICT')
        await appendPaymentAudit(tx, actor, { legalEntityId: input.legalEntityId,
          branchId: input.branchId, actionCode: 'PAYMENT_METHOD_STATUS',
          resourceType: 'PAYMENT_METHOD', resourceId: row.id,
          beforeVersion: before.version, beforeStatus: before.status,
          afterVersion: row.version, afterStatus: row.status,
          fields: ['status', 'version'] })
        return view(row)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return paymentFailure(error) }
  }
}
