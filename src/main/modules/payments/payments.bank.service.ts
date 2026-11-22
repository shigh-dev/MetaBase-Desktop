// src\main\modules\payments\payments.bank.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isBankAccountListRequest, isBankAccountIdRequest, isBankAccountCreateDraftRequest
} from '../../../shared/contracts/payments/bank-accounts'
import type { BankAccountListRequest, BankAccountIdRequest,
  BankAccountCreateDraftRequest, BankAccountSafeRecord, BankAccountListResult
} from '../../../shared/contracts/payments/bank-accounts'
import { PAYMENTS_PERMISSIONS, authorizePayment, requirePaymentsActiveDevice } from './payments.access'
import { appendPaymentAudit } from './payments.audit'
import { paymentFailure } from './payments.methods.service'
const selected = {
  id: true, legalEntityId: true, branchId: true, code: true, name: true,
  currencyCode: true, bankName: true, accountHolderName: true, status: true, type: true,
  version: true, accountNumberCiphertext: true, ibanCiphertext: true,
  createdAt: true, updatedAt: true
} as const satisfies Prisma.BankAccountSelect
type Row = Prisma.BankAccountGetPayload<{ select: typeof selected }>
function view(r: Row): BankAccountSafeRecord {
  if (!r.branchId) throw new RpcFault('ACCESS_DENIED')
  return { id: r.id, legalEntityId: r.legalEntityId, branchId: r.branchId,
    code: r.code, name: r.name, currencyCode: r.currencyCode,
    bankName: r.bankName, accountHolderName: r.accountHolderName,
    status: r.status, type: r.type, version: r.version,
    hasEncryptedAccountIdentifier: Boolean(r.accountNumberCiphertext || r.ibanCiphertext),
    createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() }
}
export const paymentBankService = {
  async list(context: RpcContext, input: BankAccountListRequest): Promise<BankAccountListResult> {
    if (!isBankAccountListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePayment(context, PAYMENTS_PERMISSIONS.BANK_VIEW,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId }
    const [total, rows] = await Promise.all([
      db.bankAccount.count({ where }), db.bankAccount.findMany({ where, select: selected,
        orderBy: [{ code: 'asc' }, { id: 'asc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize })
    ])
    return { items: rows.map(view), total, page: input.page, pageSize: input.pageSize }
  },
  async get(context: RpcContext, input: BankAccountIdRequest): Promise<BankAccountSafeRecord | null> {
    if (!isBankAccountIdRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePayment(context, PAYMENTS_PERMISSIONS.BANK_VIEW,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    const row = await db.bankAccount.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId: input.legalEntityId, branchId: input.branchId,
      id: input.bankAccountId }, select: selected })
    return row ? view(row) : null
  },
  async createDraft(context: RpcContext,
    input: BankAccountCreateDraftRequest): Promise<BankAccountSafeRecord> {
    if (!isBankAccountCreateDraftRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePayment(context, PAYMENTS_PERMISSIONS.BANK_MANAGE,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async tx => {
        await requirePaymentsActiveDevice(tx, actor, input.legalEntityId, input.branchId)
        const currency = await tx.currency.findFirst({ where: {
          code: input.currencyCode, status: 'ACTIVE' }, select: { code: true } })
        if (!currency) throw new RpcFault('INVALID_REQUEST')
        const row = await tx.bankAccount.create({ data: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, code: input.code,
          name: input.name.normalize('NFKC').trim(),
          currencyCode: input.currencyCode,
          bankName: input.bankName.normalize('NFKC').trim(),
          accountHolderName: input.accountHolderName.normalize('NFKC').trim(),
          status: 'DRAFT', type: 'BUSINESS', isDefault: false,
          isSystemProtected: false, allowReceipts: false,
          allowDisbursements: false, allowRefunds: false,
          requiresTwoPersonApproval: true, requiresExternalConfirmation: true,
          encryptionKeyReference: null, accountNumberCiphertext: null,
          ibanCiphertext: null, routingNumberCiphertext: null,
          mobileWalletIdentifierCiphertext: null,
          createdById: actor.userId, updatedById: actor.userId,
          originDeviceId: actor.deviceId
        }, select: selected })
        await appendPaymentAudit(tx, actor, {
          legalEntityId: input.legalEntityId, branchId: input.branchId,
          actionCode: 'BANK_ACCOUNT_DRAFT', resourceType: 'BANK_ACCOUNT',
          resourceId: row.id, beforeVersion: null, beforeStatus: null,
          afterVersion: row.version, afterStatus: row.status,
          fields: ['code', 'name', 'currencyCode', 'bankName', 'status']
        })
        return view(row)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return paymentFailure(error) }
  }
}
