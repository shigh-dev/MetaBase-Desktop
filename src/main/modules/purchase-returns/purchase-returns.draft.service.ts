// src/main/modules/purchase-returns/purchase-returns.draft.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { CreatePurchaseReturnDraftRequest, ReplacePurchaseReturnDraftRequest,
  PurchaseReturnIdRequest, PurchaseReturnListRequest, PurchaseReturnListResult,
  PurchaseReturnRecord, PurchaseReturnSourceListRequest, PurchaseReturnSourceListResult,
  PurchaseReturnSourceLinesRequest, PurchaseReturnSourceLinesResult } from '../../../shared/contracts/purchase-returns'
import {
  isCreatePurchaseReturnDraftRequest, isReplacePurchaseReturnDraftRequest,
  isPurchaseReturnIdRequest, isPurchaseReturnListRequest,
  isPurchaseReturnSourceListRequest, isPurchaseReturnSourceLinesRequest
} from '../../../shared/contracts/purchase-returns'
import { authorizePurchaseReturnOperation, PURCHASE_RETURN_PERMISSIONS } from
  './purchase-returns.permission-definitions'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from
  '../parties/parties.permissions'
import { purchaseReturnSummarySelect, purchaseReturnSummary,
  purchaseReturnRecord, purchaseReturnCurrencyTotals } from './purchase-returns.data'
import { createPurchaseReturnDraft, replacePurchaseReturnDraft } from
  './purchase-returns.draft.workflow'

import { isPurchaseCurrency } from '../../../shared/contracts/purchasing-validation'
import { isValidReturnMoney } from '../../../shared/contracts/purchase-return-calculations'
import { verifyPurchaseOrderScope } from '../purchasing/purchasing.orders.eligibility'
import { verifyPurchaseReturnSource } from './purchase-returns.eligibility'

async function canReadSensitiveSuppliers(context: RpcContext): Promise<boolean> {
  try {
    await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

function mapReturnError(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (['P2002', 'P2034'].includes(error.code)) throw new RpcFault('CONFLICT')
    if (['P2003', 'P2025'].includes(error.code)) throw new RpcFault('INVALID_REQUEST')
  }
  throw error
}

export const purchaseReturnsDraftService = {
  async sourceList(context: RpcContext, input: PurchaseReturnSourceListRequest): Promise<PurchaseReturnSourceListResult> {
    if (!isPurchaseReturnSourceListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchaseReturnOperation(context, PURCHASE_RETURN_PERMISSIONS.MANAGE,
      input.legalEntityId, input.branchId)
    const sensitiveRead = await canReadSensitiveSuppliers(context)
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await verifyPurchaseOrderScope(tx, actor, input.legalEntityId, input.branchId)
      const term = input.search.trim()
      const where: Prisma.PurchaseInvoiceWhereInput = {
        tenantId: actor.tenantId, legalEntityId: input.legalEntityId, branchId: input.branchId,
        status: 'POSTED', source: 'GOODS_RECEIPT', postedAt: { not: null },
        voidedAt: null, cancelledAt: null,
        supplier: { is: { status: 'ACTIVE', archivedAt: null, mergedIntoPartyId: null,
          ...(!sensitiveRead ? { privacyLevel: 'TENANT', isSensitive: false } : {}) } },
        lines: { some: {}, every: { status: 'POSTED', isTaxIncluded: false } },
        AND: [{ OR: [{ approvalReference: { startsWith: 'LOCAL_OWNER_INVOICE:' } },
          { lines: { every: { discountMinor: 0n, taxMinor: 0n } } }] }],
        ...(term ? { OR: [{ invoiceCode: { contains: term.toUpperCase() } },
          { supplierNameSnapshot: { contains: term } }] } : {})
      }
      const total = await tx.purchaseInvoice.count({ where })
      const rows = total <= (input.page - 1) * input.pageSize ? [] : await tx.purchaseInvoice.findMany({ where,
        orderBy: [{ invoiceDate: 'desc' }, { id: 'desc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize,
        select: { id: true, invoiceCode: true, invoiceDate: true, supplierNameSnapshot: true } })
      return { page: input.page, pageSize: input.pageSize, total, totalPages: Math.ceil(total / input.pageSize),
        items: rows.map(row => ({ id: row.id, invoiceCode: row.invoiceCode,
          supplierName: row.supplierNameSnapshot, invoiceDate: row.invoiceDate.toISOString() })) }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  },

  async sourceLines(context: RpcContext, input: PurchaseReturnSourceLinesRequest): Promise<PurchaseReturnSourceLinesResult> {
    if (!isPurchaseReturnSourceLinesRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchaseReturnOperation(context, PURCHASE_RETURN_PERMISSIONS.MANAGE,
      input.legalEntityId, input.branchId)
    const sensitiveRead = await canReadSensitiveSuppliers(context)
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      const { invoice, supplierName } = await verifyPurchaseReturnSource(tx, actor, input.legalEntityId,
        input.branchId, input.invoiceId, sensitiveRead)
      if (input.returnId) {
        const existing = await tx.purchaseReturn.findFirst({ where: { tenantId: actor.tenantId,
          legalEntityId: input.legalEntityId, branchId: input.branchId, id: input.returnId,
          originalPurchaseInvoiceId: invoice.id, status: 'DRAFT' }, select: { id: true } })
        if (!existing) throw new RpcFault('INVALID_REQUEST')
      }
      const groups = await tx.purchaseReturnLine.groupBy({
        by: ['originalPurchaseInvoiceLineId', 'status'], where: { tenantId: actor.tenantId,
          legalEntityId: input.legalEntityId, branchId: input.branchId,
          originalPurchaseInvoiceId: invoice.id,
          originalPurchaseInvoiceLineId: { in: invoice.lines.map(line => line.id) },
          ...(input.returnId ? { purchaseReturnId: { not: input.returnId } } : {}),
          purchaseReturn: { is: { status: { not: 'CANCELLED' } } } },
        _sum: { returnedQuantityScaled: true }
      })
      const used = new Map<string, bigint>()
      const openLines = new Set<string>()
      for (const row of groups) {
        const id = row.originalPurchaseInvoiceLineId
        used.set(id, (used.get(id) ?? 0n) + (row._sum.returnedQuantityScaled ?? 0n))
        if (row.status !== 'POSTED') openLines.add(id)
      }
      return { id: invoice.id, invoiceCode: invoice.invoiceCode, supplierName,
        invoiceDate: invoice.invoiceDate.toISOString(), legalEntityId: input.legalEntityId, branchId: input.branchId,
        items: [...invoice.lines].sort((a,b) => a.lineNumber - b.lineNumber).map(line => {
          const remaining = line.invoicedQuantityScaled - (used.get(line.id) ?? 0n)
          if (remaining < 0n) throw new RpcFault('CONFLICT')
          return { id: line.id, productName: line.productNameSnapshot,
            variantName: line.variantNameSnapshot, unitName: line.unitNameSnapshot,
            quantityScale: line.quantityScale, availableQuantityScaled:
              (openLines.has(line.id) && (line.discountMinor !== 0n || line.taxMinor !== 0n) ? 0n : remaining).toString() }
        }) }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  },

  async list(context: RpcContext, input: PurchaseReturnListRequest): Promise<PurchaseReturnListResult> {
    if (!isPurchaseReturnListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchaseReturnOperation(context, PURCHASE_RETURN_PERMISSIONS.VIEW,
      input.legalEntityId, input.branchId)
    const sensitiveRead = await canReadSensitiveSuppliers(context)
    const db = await connectDatabase()
    const where = {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId,
      ...(input.supplierPartyId ? { supplierPartyId: input.supplierPartyId } : {}),
      ...(input.originalPurchaseInvoiceId ? {
        originalPurchaseInvoiceId: input.originalPurchaseInvoiceId
      } : {}),
      ...(input.status ? { status: input.status } : {}),
      ...(!sensitiveRead ? { supplier: { is: {
        privacyLevel: 'TENANT' as const, isSensitive: false
      } } } : {})
    }
    const search=input.search?.trim()
    const filteredWhere:Prisma.PurchaseReturnWhereInput={...where,...(search?{OR:[{returnCode:{contains:search.toUpperCase()}},{supplierNameSnapshot:{contains:search}},{originalInvoice:{is:{invoiceCode:{contains:search.toUpperCase()}}}}]}:{})}
    return db.$transaction(async tx=>{
    await verifyPurchaseOrderScope(tx,actor,input.legalEntityId,input.branchId)
    const [total, rows, posted] = await Promise.all([
      tx.purchaseReturn.count({ where:filteredWhere }),
      tx.purchaseReturn.findMany({ where:filteredWhere, select:{...purchaseReturnSummarySelect,originalInvoice:{select:{invoiceCode:true}}},
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize }),
      input.status && input.status !== 'POSTED' ? Promise.resolve([]) : tx.purchaseReturnLine.groupBy({by:['currencyCode'],where:{tenantId:actor.tenantId,legalEntityId:input.legalEntityId,branchId:input.branchId,status:'POSTED',purchaseReturn:{is:{AND:[filteredWhere,{status:'POSTED'}]}}},_sum:{grossAmountMinor:true,discountMinor:true,taxMinor:true,lineTotalMinor:true},orderBy:{currencyCode:'asc'},take:129})
    ])
    if(posted.length>128)throw new RpcFault('CONFLICT')
    const postedTotals=posted.map(row=>{
      const grossAmountMinor=row._sum.grossAmountMinor??0n,discountMinor=row._sum.discountMinor??0n,taxMinor=row._sum.taxMinor??0n,lineTotalMinor=row._sum.lineTotalMinor??0n
      if(!isPurchaseCurrency(row.currencyCode)||!isValidReturnMoney({grossAmountMinor,discountMinor,taxMinor,lineTotalMinor}))throw new RpcFault('CONFLICT')
      return {currencyCode:row.currencyCode,grossMinor:grossAmountMinor.toString(),discountMinor:discountMinor.toString(),taxMinor:taxMinor.toString(),totalMinor:lineTotalMinor.toString()}
    })
    const codes=[...new Set([...rows.flatMap(row=>purchaseReturnCurrencyTotals(row.currencyTotalsSnapshot).map(t=>t.currencyCode)),...postedTotals.map(t=>t.currencyCode)])]
    const currencies=codes.length ? await tx.currency.findMany({where:{code:{in:codes}},select:{code:true,minorUnits:true}}) : []
    const currencyMinorUnits=Object.fromEntries(currencies.filter(c=>c.minorUnits>=0&&c.minorUnits<=6).map(c=>[c.code,c.minorUnits]))
    return { items: rows.map(row=>{
      const summary=purchaseReturnSummary(row)
      // RPC responses must be trees, not repeated references to the same object.
      const rowUnits=Object.fromEntries((summary.currencyTotals ?? purchaseReturnCurrencyTotals(row.currencyTotalsSnapshot)).flatMap(t=>
        Object.hasOwn(currencyMinorUnits,t.currencyCode)?[[t.currencyCode,currencyMinorUnits[t.currencyCode]] as const]:[]))
      return {...summary,originalInvoiceCode:row.originalInvoice.invoiceCode,currencyMinorUnits:rowUnits}
    }), page: input.page,
      pageSize: input.pageSize, total, totalPages: Math.ceil(total / input.pageSize),postedTotals,currencyMinorUnits }
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:20000})
  },

  async get(context: RpcContext, input: PurchaseReturnIdRequest): Promise<PurchaseReturnRecord | null> {
    if (!isPurchaseReturnIdRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchaseReturnOperation(context, PURCHASE_RETURN_PERMISSIONS.VIEW,
      input.legalEntityId, input.branchId)
    const sensitiveRead = await canReadSensitiveSuppliers(context)
    const db = await connectDatabase()
    return db.$transaction(async tx => {
    await verifyPurchaseOrderScope(tx, actor, input.legalEntityId, input.branchId)
    const row = await tx.purchaseReturn.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, id: input.returnId,
      ...(!sensitiveRead ? { supplier: { is: {
        privacyLevel: 'TENANT' as const, isSensitive: false
      } } } : {})
    }, include: { lines: { take: 101 }, originalInvoice:{select:{invoiceCode:true}} } })
    if(!row)return null
    if (row.lines.length > 100 || row.expectedLineCount !== row.lines.length) throw new RpcFault('CONFLICT')
    const record=purchaseReturnRecord(row)
    const currencies=await tx.currency.findMany({where:{code:{in:record.currencyTotals.map(t=>t.currencyCode)}},select:{code:true,minorUnits:true}})
    return {...record,originalInvoiceCode:row.originalInvoice.invoiceCode,currencyMinorUnits:Object.fromEntries(currencies.filter(c=>c.minorUnits>=0&&c.minorUnits<=6).map(c=>[c.code,c.minorUnits]))}
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  },

  async create(context: RpcContext,
    input: CreatePurchaseReturnDraftRequest): Promise<PurchaseReturnRecord> {
    if (!isCreatePurchaseReturnDraftRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchaseReturnOperation(context, PURCHASE_RETURN_PERMISSIONS.MANAGE,
      input.legalEntityId, input.branchId)
    const sensitiveRead = await canReadSensitiveSuppliers(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction((tx) => createPurchaseReturnDraft(tx, actor,
        input, sensitiveRead), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapReturnError(error) }
  },

  async replaceDraft(context: RpcContext,
    input: ReplacePurchaseReturnDraftRequest): Promise<PurchaseReturnRecord> {
    if (!isReplacePurchaseReturnDraftRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizePurchaseReturnOperation(context, PURCHASE_RETURN_PERMISSIONS.MANAGE,
      input.legalEntityId, input.branchId)
    const sensitiveRead = await canReadSensitiveSuppliers(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction((tx) => replacePurchaseReturnDraft(tx, actor,
        input, sensitiveRead), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapReturnError(error) }
  }
}
