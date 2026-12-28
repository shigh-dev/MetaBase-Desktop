// src/main/modules/purchasing/purchasing.direct.service.ts
import { invoiceWarehouseGroups } from '../inventory/inventory.invoice-warehouses'
import { createHash } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import { authorizeInventoryOperation, INVENTORY_PERMISSIONS } from '../inventory/inventory.permission-definitions'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS, requireAccountingDevice } from '../accounting/accounting.access'
import { authorizePurchasingOperation, PURCHASING_PERMISSIONS as P } from './purchasing.permission-definitions'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { canProvisionPurchaseBaseVariant, verifyPurchaseOrderScope, verifyPurchaseSupplier } from './purchasing.orders.eligibility'
import { createDraftOrder, requestSignature } from './purchasing.orders.workflow'
import { transitionPurchaseOrder } from './purchasing.orders.lifecycle.workflow'
import { createGoodsReceiptDraft } from './purchasing.receipts.workflow'
import { createPurchaseInvoiceFromPostedReceipt, confirmLocalPurchaseInvoice } from './purchasing.invoices.workflow'
import { enablePurchasePayableCurrency } from './purchasing.invoices.accounting-setup'
import { readPurchaseFx, ledgerSupportsCurrency } from './purchasing.exchange-rate.service'
import { postPurchaseInvoice } from './purchasing.invoices.posting'
import { inspectPurchaseInvoiceIntegrityEvidence } from './purchasing.invoices.integrity'
import { invoiceCurrencyTotals } from './purchasing.invoices.data'
import { mayViewSensitiveInvoiceSupplier, mapPurchaseInvoiceFailure } from './purchasing.invoices.service'
import { authorize as authorizeSettlement, requireScope as requireSettlementScope, loadInvoice as loadSettlementInvoice, configuration as settlementConfiguration, postPurchaseSettlementInTransaction } from './purchasing.settlement.service'
import { isDirectPurchaseRequest, isMatchingDirectPurchase, matchesDirectPurchasePaymentTotal } from '../../../shared/contracts/purchase-direct'
import type { DirectPurchaseRequest, DirectPurchaseResult, DirectPurchasePaymentResult } from '../../../shared/contracts/purchase-direct'
import type { CreatePurchaseOrderRequest } from '../../../shared/contracts/purchase-orders'

type Tx = Prisma.TransactionClient
const permissions = [P.ORDERS_MANAGE, P.RECEIPTS_MANAGE, P.RECEIPTS_LOCAL,
  P.INVOICES_MANAGE, P.INVOICES_LOCAL, P.INVOICES_POST, P.INVOICES_VIEW] as const

function sameActor(a: PurchasingActor, b: PurchasingActor): boolean {
  return a.tenantId === b.tenantId && a.userId === b.userId && a.membershipId === b.membershipId &&
    a.deviceId === b.deviceId && a.sessionId === b.sessionId
}
function keys(token: string) {
  const hash = createHash('sha256').update(token, 'utf8').digest('hex')
  return { order: `direct-order:${hash}`, receipt: `direct-receipt:${hash}`, invoice: `direct-invoice:${hash}`, payment: `direct-payment:${hash}` }
}

export async function executeDirectPurchaseTransaction(tx: Tx, actor: PurchasingActor,
  input: DirectPurchaseRequest, sensitive: boolean, allowForeignLedgerSetup=false): Promise<DirectPurchaseResult> {
  if (!isDirectPurchaseRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
  const q = input.order
  const scope = { legalEntityId: q.legalEntityId, branchId: q.branchId }
  const where = { tenantId: actor.tenantId, ...scope }
  const warehouseId = q.receivingWarehouseId
  if (!warehouseId) throw new RpcFault('INVALID_PAYLOAD')
  const ids = keys(q.idempotencyKey)
  const groups=invoiceWarehouseGroups(q.lines,warehouseId)
  const receiptKey=(id:string)=>id===warehouseId?ids.receipt:"direct-receipt:"+createHash("sha256").update(JSON.stringify([ids.receipt,id])).digest("hex")
  const draft: CreatePurchaseOrderRequest = { ...q, idempotencyKey: ids.order, allowPartialDelivery: false }
  const signature = input.payment ? 'direct-paid-v1:' + createHash('sha256').update(JSON.stringify([
    requestSignature(draft), input.payment.mode, input.payment.amountMinor, input.discountBasisPoints ?? 0
    , ...(input.labor ? [input.labor.currencyCode, input.labor.amountMinor] : [])
  ]), 'utf8').digest('hex') : input.labor ? 'direct-labor-v1:' + createHash('sha256').update(JSON.stringify([requestSignature(draft), input.discountBasisPoints ?? 0, input.labor.currencyCode, input.labor.amountMinor])).digest('hex') : requestSignature(draft)
  await verifyPurchaseOrderScope(tx, actor, scope.legalEntityId, scope.branchId)
  await requireAccountingDevice(tx, actor, scope.legalEntityId, scope.branchId)
  await verifyPurchaseSupplier(tx, actor, q.supplierPartyId, sensitive)

  async function result(orderId: string): Promise<DirectPurchaseResult> {
    const [order, receipt, invoice] = await Promise.all([
      tx.purchaseOrder.findFirst({ where: { ...where, id: orderId, idempotencyKey: ids.order }, select: {
        id: true, orderCode: true, supplierPartyId: true, receivingWarehouseId: true, status: true,
        createdById: true, sourceKey: true, expectedLineCount: true } }),
      tx.goodsReceipt.findFirst({ where: { ...where, idempotencyKey: ids.receipt }, select: {
        id: true, receiptCode: true, purchaseOrderId: true, supplierPartyId: true, warehouseId: true, status: true,
        postedById: true, postedLineCount: true } }),
      tx.purchaseInvoice.findFirst({ where: { ...where, idempotencyKey: ids.invoice }, include: { lines: true } })
    ])
    if (!order || !receipt || !invoice || order.createdById !== actor.userId || order.sourceKey !== signature ||
      order.supplierPartyId !== q.supplierPartyId || order.receivingWarehouseId !== warehouseId ||
      order.status !== 'RECEIVED' || order.expectedLineCount !== q.lines.length ||
      receipt.status !== 'POSTED' || receipt.purchaseOrderId !== order.id || receipt.supplierPartyId !== q.supplierPartyId ||
      receipt.warehouseId !== warehouseId || receipt.postedById !== actor.userId || receipt.postedLineCount !== groups.get(warehouseId)!.length ||
      invoice.status !== 'POSTED' || invoice.sourceEventId !== receipt.id || invoice.purchaseOrderId !== order.id ||
      invoice.supplierPartyId !== q.supplierPartyId || invoice.postedById !== actor.userId ||
      invoice.expectedLineCount !== q.lines.length) throw new RpcFault('CONFLICT')
    const receipts:{id:string;code:string;warehouseId:string}[]=[]
    for(const [id,group] of groups){
      const current=await tx.goodsReceipt.findFirst({where:{...where,idempotencyKey:receiptKey(id),purchaseOrderId:order.id,warehouseId:id,status:'POSTED',postedById:actor.userId},select:{id:true,receiptCode:true,postedLineCount:true}})
      if(!current||current.postedLineCount!==group.length)throw new RpcFault('CONFLICT')
      receipts.push({id:current.id,code:current.receiptCode,warehouseId:id})
    }
    const expectedInvoiceRequest = { ...scope, goodsReceiptId: receipt.id, idempotencyKey: ids.invoice,
      description: q.description ?? null, ...(input.discountBasisPoints ? { discountBasisPoints: input.discountBasisPoints } : {}), ...(input.labor ? { labor: input.labor } : {}) }
    const expectedSignature = createHash('sha256').update(JSON.stringify(receipts.length>1?{...expectedInvoiceRequest,receiptIds:receipts.map(row=>row.id)}:expectedInvoiceRequest), 'utf8').digest('hex')
    if (invoice.sourceKey !== expectedSignature || new Set(invoice.lines.map(line=>line.goodsReceiptId)).size!==receipts.length || invoice.lines.some(line => line.taxMinor !== 0n || !receipts.some(receipt=>receipt.id===line.goodsReceiptId&&receipt.warehouseId===line.warehouseId))) throw new RpcFault('CONFLICT')
    const { report, journalCode } = await inspectPurchaseInvoiceIntegrityEvidence(tx, actor, invoice)
    if (!report.valid || !report.payablesPosted) throw new RpcFault('CONFLICT')
    const totals = invoiceCurrencyTotals(invoice.currencyTotalsSnapshot)
    if (!journalCode || totals.length !== 1) throw new RpcFault('CONFLICT')
    let initialPayment: DirectPurchasePaymentResult | undefined
    if (input.payment) {
      if (!matchesDirectPurchasePaymentTotal(input.payment, totals[0].totalMinor)) throw new RpcFault('CONFLICT')
      const paymentScope = { ...scope, invoiceId: invoice.id }
      await requireSettlementScope(tx, actor, paymentScope)
      const settlement = await loadSettlementInvoice(tx, actor, paymentScope)
      const p = settlement.payments.find(row => row.idempotencyKey === ids.payment)
      if (!p || p.createdById !== actor.userId || p.originDeviceId !== actor.deviceId ||
        p.amountMinor.toString() !== input.payment.amountMinor || p.allocations[0]?.targetOutstandingBeforeMinor !== settlement.total ||
        p.journalEntries.length !== 1 || !p.journalEntries[0]) throw new RpcFault('CONFLICT')
      initialPayment = { paymentId: p.id, paymentCode: p.paymentCode, journalCode: p.journalEntries[0].entryCode, amountMinor: p.amountMinor.toString() }
    }
    const value: DirectPurchaseResult = { ...scope, supplierPartyId: q.supplierPartyId, warehouseId,
      orderId: order.id, orderCode: order.orderCode, receiptId: receipt.id, receiptCode: receipt.receiptCode,...(receipts.length>1?{receipts}:{}),
      invoiceId: invoice.id, invoiceCode: invoice.invoiceCode, journalCode,
      currencyCode: totals[0].currencyCode, totalMinor: totals[0].totalMinor, status: 'POSTED', ...(initialPayment ? { initialPayment } : {}) }
    if (!isMatchingDirectPurchase(value, input)) throw new RpcFault('CONFLICT')
    return value
  }
  const previous = await tx.purchaseOrder.findFirst({ where: { tenantId: actor.tenantId,
    branchId: scope.branchId, idempotencyKey: ids.order }, select: { id: true } })
  if (previous) return result(previous.id)
  const [settings, payable, warehouse] = await Promise.all([
    tx.legalEntitySettings.findFirst({ where: { tenantId: actor.tenantId, legalEntityId: scope.legalEntityId },
      select: { functionalCurrencyCode: true } }),
    tx.partyAccount.findFirst({ where: { tenantId: actor.tenantId, legalEntityId: scope.legalEntityId,
      partyId: q.supplierPartyId, currencyCode: q.lines[0].currencyCode, accountType: 'PAYABLE',
      status: 'ACTIVE', ledgerAccountId: { not: null } }, select: { id: true,ledgerAccountId:true } }),
    tx.warehouse.findFirst({ where: { ...where, id: warehouseId, status: 'ACTIVE', archivedAt: null,
      allowReceiving: true, allowPurchaseReceiving: true, isVirtualWarehouse: false, isQuarantineWarehouse: false,
      requireLocationTracking: false, requireBinTracking: false }, select: { id: true } })
  ])
  if (!settings || !warehouse)
    throw new RpcFault('INVALID_REQUEST')
  if (!payable?.ledgerAccountId) throw new RpcFault('SETUP_REQUIRED')
  if(settings.functionalCurrencyCode!==q.lines[0].currencyCode){
    await readPurchaseFx(tx,where,q.lines[0].currencyCode,new Date())
    const ledger=await tx.ledgerAccount.findFirst({where:{tenantId:actor.tenantId,legalEntityId:q.legalEntityId,id:payable.ledgerAccountId}})
    if(!ledger)throw new RpcFault('SETUP_REQUIRED')
    if(!ledgerSupportsCurrency(ledger,q.lines[0].currencyCode,settings.functionalCurrencyCode)){
      if(!allowForeignLedgerSetup)throw new RpcFault('SETUP_REQUIRED')
      await enablePurchasePayableCurrency(tx,actor,q.legalEntityId,payable.ledgerAccountId,new Date())
    }
  }
  for(const id of groups.keys())if(!await tx.warehouse.findFirst({where:{...where,id,status:'ACTIVE',archivedAt:null,allowReceiving:true,allowPurchaseReceiving:true,isVirtualWarehouse:false,isQuarantineWarehouse:false,requireLocationTracking:false,requireBinTracking:false},select:{id:true}}))throw new RpcFault('INVALID_REQUEST')
  const order = await createDraftOrder(tx, actor, draft, sensitive, signature)
  const approved = await transitionPurchaseOrder(tx, actor, { ...scope, orderId: order.id,
    version: order.version, action: 'CONFIRM_LOCAL' }, sensitive)
  if (approved.status !== 'APPROVED' || approved.id !== order.id || approved.supplierPartyId !== q.supplierPartyId ||
    approved.receivingWarehouseId !== warehouseId || approved.lines.length !== q.lines.length) throw new RpcFault('CONFLICT')
  const receipts:{id:string;code:string;warehouseId:string}[]=[]
  for(const [id,group] of groups){
    const lineKeys=new Set(group.map(line=>line.lineKey))
    const receipt=await createGoodsReceiptDraft(tx,actor,{...scope,purchaseOrderId:order.id,warehouseId:id,idempotencyKey:receiptKey(id),confirmGoodAndPost:true,
      lines:approved.lines.filter(line=>lineKeys.has(line.lineKey)).map(line=>({lineKey:line.lineKey,purchaseOrderLineId:line.id,physicallyReceivedQuantityScaled:line.orderedQuantityScaled}))},sensitive)
    if(receipt.status!=='POSTED'||receipt.purchaseOrderId!==order.id||receipt.warehouseId!==id||receipt.expectedLineCount!==group.length)throw new RpcFault('CONFLICT')
    receipts.push({id:receipt.id,code:receipt.receiptCode,warehouseId:id})
  }
  const receipt=receipts[0]
  const invoice = await createPurchaseInvoiceFromPostedReceipt(tx, actor, { ...scope,
    goodsReceiptId: receipt.id, idempotencyKey: ids.invoice, description: q.description ?? null,
    ...(input.discountBasisPoints ? { discountBasisPoints: input.discountBasisPoints } : {}), ...(input.labor ? { labor: input.labor } : {}) }, sensitive,receipts.slice(1).map(row=>row.id))
  if (invoice.lines.some(line => line.taxMinor !== '0')) throw new RpcFault('INVALID_REQUEST')
  const confirmed = await confirmLocalPurchaseInvoice(tx, actor, { ...scope, invoiceId: invoice.id,
    version: invoice.version, confirmed: true }, sensitive)
  if (confirmed.status !== 'APPROVED') throw new RpcFault('CONFLICT')
  const posted = await postPurchaseInvoice(tx, actor, { ...scope, invoiceId: confirmed.id,
    version: confirmed.version, confirmed: true }, sensitive, !!input.labor)
  if (posted.status !== 'POSTED' || !posted.journalCode || posted.id !== confirmed.id ||
    posted.purchaseOrderId !== order.id || posted.goodsReceiptId !== receipt.id ||
    posted.supplierPartyId !== q.supplierPartyId || posted.expectedLineCount !== q.lines.length ||
    posted.currencyTotals.length !== 1) throw new RpcFault('CONFLICT')
  let initialPayment: DirectPurchasePaymentResult | undefined
  if (input.payment) {
    const paymentScope = { ...scope, invoiceId: posted.id }
    await requireSettlementScope(tx, actor, paymentScope)
    const settlement = await loadSettlementInvoice(tx, actor, paymentScope)
    if (settlement.paid !== 0n || !matchesDirectPurchasePaymentTotal(input.payment, settlement.total.toString()))
      throw new RpcFault('INVALID_REQUEST')
    const config = await settlementConfiguration(tx, settlement, new Date())
    if (config.blocker !== null) throw new RpcFault('SETUP_REQUIRED')
    const payment = await postPurchaseSettlementInTransaction(tx, actor, { ...paymentScope, version: settlement.invoice.version,
      currencyCode: settlement.currencyCode, amountMinor: input.payment.amountMinor,
      expectedOutstandingMinor: settlement.outstanding.toString(), configurationFingerprint: config.fingerprint,
      idempotencyKey: ids.payment, confirmed: true })
    if (payment.invoiceId !== posted.id || payment.idempotencyKey !== ids.payment ||
      payment.amountMinor !== input.payment.amountMinor || payment.currencyCode !== posted.currencyTotals[0].currencyCode)
      throw new RpcFault('CONFLICT')
    initialPayment = { paymentId: payment.paymentId, paymentCode: payment.paymentCode,
      journalCode: payment.journalCode, amountMinor: payment.amountMinor }
  }
  const value: DirectPurchaseResult = { ...scope, supplierPartyId: q.supplierPartyId, warehouseId,
    orderId: order.id, orderCode: order.orderCode, receiptId: receipt.id, receiptCode: receipt.code,...(receipts.length>1?{receipts}:{}),
    invoiceId: posted.id, invoiceCode: posted.invoiceCode, journalCode: posted.journalCode,
    currencyCode: posted.currencyTotals[0].currencyCode, totalMinor: posted.currencyTotals[0].totalMinor,
    status: 'POSTED', ...(initialPayment ? { initialPayment } : {}) }
  if (!isMatchingDirectPurchase(value, input)) throw new RpcFault('CONFLICT')
  return value
}

export async function executeDirectPurchase(context: RpcContext, input: DirectPurchaseRequest): Promise<DirectPurchaseResult> {
  if (!isDirectPurchaseRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
  const { legalEntityId, branchId } = input.order
  const [actor, ...others] = await Promise.all([
    ...permissions.map(p => authorizePurchasingOperation(context, p, legalEntityId, branchId)),
    authorizeFeatureOperation(context, 'settings.manage', { scope: 'TENANT' }),
    authorizeInventoryOperation(context, INVENTORY_PERMISSIONS.BALANCES_VIEW, legalEntityId, branchId),
    authorizeAccounting(context, ACCOUNTING_PERMISSIONS.POSTING_MANAGE, legalEntityId),
    ...(input.labor ? [authorizeAccounting(context, ACCOUNTING_PERMISSIONS.ACCOUNTS_MANAGE, legalEntityId)] : [])
  ])
  if (!actor || others.some(other => !sameActor(actor, other))) throw new RpcFault('ACCESS_DENIED')
  if (input.payment) {
    const paymentActor = await authorizeSettlement(context, { legalEntityId, branchId })
    if (!sameActor(actor, paymentActor)) throw new RpcFault('ACCESS_DENIED')
  }
  if (input.order.lines.some(line => line.productVariantId === null) && !await canProvisionPurchaseBaseVariant(context, actor))
    throw new RpcFault('ACCESS_DENIED')
  const sensitive = await mayViewSensitiveInvoiceSupplier(context)
  const db = await connectDatabase()
  const settings=await db.legalEntitySettings.findFirst({where:{tenantId:actor.tenantId,legalEntityId},select:{functionalCurrencyCode:true}})
  let allowForeignLedgerSetup=false
  if(settings&&settings.functionalCurrencyCode!==input.order.lines[0].currencyCode){
    const permission=await authorizeAccounting(context,ACCOUNTING_PERMISSIONS.ACCOUNTS_MANAGE,legalEntityId)
    if(!sameActor(actor,permission))throw new RpcFault('ACCESS_DENIED')
    allowForeignLedgerSetup=true
  }
  try {
    return await db.$transaction(tx => executeDirectPurchaseTransaction(tx, actor, input, sensitive,allowForeignLedgerSetup),
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 45000 })
  } catch (error: unknown) { return mapPurchaseInvoiceFailure(error) }
}
