// src/main/modules/purchasing/purchasing.invoices.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizePurchasingOperation, PURCHASING_PERMISSIONS } from
  './purchasing.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { isPurchaseInvoiceListRequest, isPurchaseInvoiceIdRequest,
  isCreatePurchaseInvoiceFromReceiptRequest, isConfirmLocalPurchaseInvoiceRequest, isPostPurchaseInvoiceRequest } from '../../../shared/contracts/purchase-invoices'
import type { PurchaseInvoiceListRequest, PurchaseInvoiceIdRequest,
  CreatePurchaseInvoiceFromReceiptRequest, PurchaseInvoiceListResult,
  PurchaseInvoiceRecord, ConfirmLocalPurchaseInvoiceRequest, PostPurchaseInvoiceRequest, PurchaseInvoicePostingBlocker } from '../../../shared/contracts/purchase-invoices'
import { purchaseInvoiceSummarySelect, purchaseInvoiceSummary,
  purchaseInvoiceRecord } from './purchasing.invoices.data'
import { createPurchaseInvoiceFromPostedReceipt, canConfirmLocalInvoice, confirmLocalPurchaseInvoice } from './purchasing.invoices.workflow'

import { authorizeAccounting, ACCOUNTING_PERMISSIONS, requireAccountingDevice } from '../accounting/accounting.access'
import { planPurchaseInvoicePosting, postPurchaseInvoice } from './purchasing.invoices.posting'
import { findVerifiedPurchaseInvoiceJournal } from './purchasing.invoices.integrity'

function sameActor(a: Awaited<ReturnType<typeof authorizePurchasingOperation>>, b: Awaited<ReturnType<typeof authorizePurchasingOperation>>): boolean {
  return a.tenantId === b.tenantId && a.userId === b.userId && a.membershipId === b.membershipId &&
    a.deviceId === b.deviceId && a.sessionId === b.sessionId
}

async function authorizePost(context: RpcContext, scope: PurchaseInvoiceIdRequest) {
  const actor = await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.INVOICES_POST,
    scope.legalEntityId, scope.branchId)
  const local = await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.INVOICES_LOCAL, scope.legalEntityId, scope.branchId)
  if (!sameActor(actor, local)) throw new RpcFault('ACCESS_DENIED')
  const accounting = await authorizeAccounting(context, ACCOUNTING_PERMISSIONS.POSTING_MANAGE, scope.legalEntityId)
  if (actor.tenantId !== accounting.tenantId || actor.membershipId !== accounting.membershipId ||
    actor.userId !== accounting.userId || actor.deviceId !== accounting.deviceId || actor.sessionId !== accounting.sessionId)
    throw new RpcFault('ACCESS_DENIED')
  return actor
}

async function maySetupLabor(context: RpcContext, scope: PurchaseInvoiceIdRequest, actor: Awaited<ReturnType<typeof authorizePost>>): Promise<boolean> {
  try { return sameActor(actor, await authorizeAccounting(context, ACCOUNTING_PERMISSIONS.ACCOUNTS_MANAGE, scope.legalEntityId)) }
  catch (error) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

export async function mayViewSensitiveInvoiceSupplier(context: RpcContext): Promise<boolean> {
  try {
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

export function mapPurchaseInvoiceFailure(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (['P2002', 'P2034'].includes(error.code)) throw new RpcFault('CONFLICT')
    if (['P2003', 'P2025'].includes(error.code)) throw new RpcFault('INVALID_REQUEST')
  }
  throw error
}

async function mayConfirmInvoice(context: RpcContext, scope: PurchaseInvoiceIdRequest, actor: Awaited<ReturnType<typeof authorizePurchasingOperation>>): Promise<boolean> {
  try {
    const [manage, local] = await Promise.all([
      authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.INVOICES_MANAGE, scope.legalEntityId, scope.branchId),
      authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.INVOICES_LOCAL, scope.legalEntityId, scope.branchId)
    ])
    return sameActor(actor, manage) && sameActor(actor, local)
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

export const purchaseInvoicesService = {
  async list(context: RpcContext, request: PurchaseInvoiceListRequest): Promise<PurchaseInvoiceListResult> {
    if (!isPurchaseInvoiceListRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchasingOperation(context,
      PURCHASING_PERMISSIONS.INVOICES_VIEW, request.legalEntityId, request.branchId)
    const sensitiveRead = await mayViewSensitiveInvoiceSupplier(context)
    const db = await connectDatabase()
    const where = {
      tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
      branchId: request.branchId,
      ...(request.supplierPartyId ? { supplierPartyId: request.supplierPartyId } : {}),
      ...(request.status ? { status: request.status } : {}),
      ...(!sensitiveRead ? { supplier: { is: {
        isSensitive: false, privacyLevel: 'TENANT' as const
      } } } : {})
    }
    const [total, rows] = await db.$transaction([
      db.purchaseInvoice.count({ where }),
      db.purchaseInvoice.findMany({ where, select: purchaseInvoiceSummarySelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (request.page - 1) * request.pageSize, take: request.pageSize })
    ], { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    return { items: rows.map(purchaseInvoiceSummary), page: request.page,
      pageSize: request.pageSize, total,
      totalPages: Math.ceil(total / request.pageSize) }
  },

  async get(context: RpcContext,
    request: PurchaseInvoiceIdRequest): Promise<PurchaseInvoiceRecord | null> {
    if (!isPurchaseInvoiceIdRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchasingOperation(context,
      PURCHASING_PERMISSIONS.INVOICES_VIEW, request.legalEntityId, request.branchId)
    const sensitiveRead = await mayViewSensitiveInvoiceSupplier(context)
    const db = await connectDatabase()
    const where = { tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
      branchId: request.branchId, id: request.invoiceId,
      ...(!sensitiveRead ? { supplier: { is: { isSensitive: false, privacyLevel: 'TENANT' as const } } } : {}) }
    const identity = await db.purchaseInvoice.findFirst({ where, select: { status: true } })
    if (!identity) return null
    const canManage = identity.status === 'DRAFT' && await mayConfirmInvoice(context, request, actor)
    let postingActor: Awaited<ReturnType<typeof authorizePost>> | null = null
    if (identity.status === 'APPROVED') {
      try {
        const candidate = await authorizePost(context, request)
        if (sameActor(actor, candidate)) postingActor = candidate
      } catch (error: unknown) {
        if (!(error instanceof RpcFault) || error.code !== 'ACCESS_DENIED') throw error
      }
    }
    const allowLaborSetup = postingActor ? await maySetupLabor(context, request, postingActor) : false
    return db.$transaction(async tx => {
      const row = await tx.purchaseInvoice.findFirst({ where, include: { lines: true } })
      if (!row) return null
      const record = purchaseInvoiceRecord(row)
      const [receipt, currencies] = await Promise.all([
        tx.goodsReceipt.findFirst({ where: { tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
          branchId: request.branchId, id: record.goodsReceiptId }, select: { receiptCode: true } }),
        tx.currency.findMany({ where: { code: { in: record.currencyTotals.map(total => total.currencyCode) } },
          select: { code: true, minorUnits: true } })
      ])
      const currencyMinorUnits = Object.fromEntries(currencies.filter(currency =>
        Number.isInteger(currency.minorUnits) && currency.minorUnits >= 0 && currency.minorUnits <= 6
      ).map(currency => [currency.code, currency.minorUnits]))
      const canConfirmLocal = row.status === 'DRAFT' && canManage && await canConfirmLocalInvoice(tx, actor, row)
      let postingBlocker: PurchaseInvoicePostingBlocker | null | undefined
      if (row.status === 'APPROVED') {
        postingBlocker = 'ACCESS_DENIED'
        if (postingActor) {
          try {
            await requireAccountingDevice(tx, postingActor, request.legalEntityId, request.branchId)
            postingBlocker = (await planPurchaseInvoicePosting(tx, postingActor, row, new Date(), allowLaborSetup)).blocker
          } catch (error: unknown) {
            if (!(error instanceof RpcFault) || error.code !== 'ACCESS_DENIED') throw error
          }
        }
      }
      const journal = row.status === 'POSTED' ? await findVerifiedPurchaseInvoiceJournal(tx, actor, row) : null
      return { ...record, ...(receipt ? { receiptCode: receipt.receiptCode } : {}), currencyMinorUnits, canConfirmLocal,
        ...(postingBlocker !== undefined ? { postingBlocker } : {}), ...(journal ? { journalCode: journal.entryCode } : {}) }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20000 })
  },

  async confirmLocal(context: RpcContext, request: ConfirmLocalPurchaseInvoiceRequest): Promise<PurchaseInvoiceRecord> {
    if (!isConfirmLocalPurchaseInvoiceRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    const manager = await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.INVOICES_MANAGE, request.legalEntityId, request.branchId)
    const actor = await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.INVOICES_LOCAL,
      request.legalEntityId, request.branchId)
    if (!sameActor(manager, actor)) throw new RpcFault('ACCESS_DENIED')
    const sensitiveRead = await mayViewSensitiveInvoiceSupplier(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction(tx => confirmLocalPurchaseInvoice(tx, actor, request, sensitiveRead),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20000 })
    } catch (error: unknown) { return mapPurchaseInvoiceFailure(error) }
  },

  async post(context: RpcContext, request: PostPurchaseInvoiceRequest): Promise<PurchaseInvoiceRecord> {
    if (!isPostPurchaseInvoiceRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePost(context, request)
    const allowLaborSetup = await maySetupLabor(context, request, actor)
    const sensitiveRead = await mayViewSensitiveInvoiceSupplier(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction(tx => postPurchaseInvoice(tx, actor, request, sensitiveRead, allowLaborSetup),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20000 })
    } catch (error: unknown) { return mapPurchaseInvoiceFailure(error) }
  },

  async createFromReceipt(context: RpcContext,
    request: CreatePurchaseInvoiceFromReceiptRequest): Promise<PurchaseInvoiceRecord> {
    if (!isCreatePurchaseInvoiceFromReceiptRequest(request)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }
    const actor = await authorizePurchasingOperation(context,
      PURCHASING_PERMISSIONS.INVOICES_MANAGE, request.legalEntityId, request.branchId)
    const sensitiveRead = await mayViewSensitiveInvoiceSupplier(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction((tx) => createPurchaseInvoiceFromPostedReceipt(
        tx, actor, request, sensitiveRead
      ), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapPurchaseInvoiceFailure(error) }
  }
}
