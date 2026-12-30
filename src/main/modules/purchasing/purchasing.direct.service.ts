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
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { authorizePaymentMethodManage, authorizePayment, PAYMENTS_PERMISSIONS, requirePaymentsActiveDevice } from '../payments/payments.access'
import { readDashboardCashLedger } from '../dashboard/dashboard-finance.service'
import { PurchaseStageFault } from './purchasing.policies'
import { prepareSettlement } from './purchasing.settlement.setup'
import { preparePurchaseAccounting, enablePurchasePayableCurrency } from './purchasing.invoices.accounting-setup'
import { readPurchaseFx, ledgerSupportsCurrency } from './purchasing.exchange-rate.service'
import { postPurchaseInvoice } from './purchasing.invoices.posting'
import { inspectPurchaseInvoiceIntegrityEvidence } from './purchasing.invoices.integrity'
import { invoiceCurrencyTotals } from './purchasing.invoices.data'
import { mayViewSensitiveInvoiceSupplier, mapPurchaseInvoiceFailure } from './purchasing.invoices.service'
import { authorize as authorizeSettlement, requireScope as requireSettlementScope, loadInvoice as loadSettlementInvoice, configuration as settlementConfiguration, postPurchaseSettlementInTransaction } from './purchasing.settlement.service'
import { isDirectPurchaseRequest, isMatchingDirectPurchase, matchesDirectPurchasePaymentTotal } from '../../../shared/contracts/purchase-direct'
import type { DirectPurchaseRequest, DirectPurchaseResult, DirectPurchasePaymentResult, DirectPurchaseCashRequest, DirectPurchaseCashResult } from '../../../shared/contracts/purchase-direct'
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
  input: DirectPurchaseRequest, sensitive: boolean, allowForeignLedgerSetup=false,
  setup: { accounting: boolean; sensitive: boolean; settlement: boolean } = { accounting: false, sensitive: false, settlement: false },
  onStage: (stage: string) => void = () => undefined): Promise<DirectPurchaseResult> {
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
  onStage('scope')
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
  if (previous) { onStage('idempotent-replay'); return result(previous.id) }
  onStage('purchase-preflight')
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
  const entity = { tenantId: actor.tenantId, legalEntityId: q.legalEntityId }
  const now = new Date(), currencyCode = q.lines[0].currencyCode
  if(settings.functionalCurrencyCode!==currencyCode){
    onStage('exchange-rate')
    await readPurchaseFx(tx,entity,currencyCode,now)
    if (payable?.ledgerAccountId) {
      const ledger=await tx.ledgerAccount.findFirst({where:{...entity,id:payable.ledgerAccountId}})
      if(!ledger)throw new PurchaseStageFault('SETUP_REQUIRED','PAYABLE_LEDGER_MISSING')
      if(!ledgerSupportsCurrency(ledger,currencyCode,settings.functionalCurrencyCode)){
        if(!allowForeignLedgerSetup)throw new PurchaseStageFault('SETUP_REQUIRED','PAYABLE_CURRENCY_NOT_ENABLED')
        await enablePurchasePayableCurrency(tx,actor,q.legalEntityId,payable.ledgerAccountId,now)
      }
    }
  }
  // Missing setup may be provisioned only through the existing owner-authorized
  // accounting workflow, never by bypassing invoice/ledger integrity checks.
  const [period, primaryRule] = await Promise.all([
    tx.accountingPeriod.findFirst({where:{...entity,status:'OPEN',type:'REGULAR',allowAutomaticPosting:true,startsAt:{lte:now},endsAt:{gt:now}},select:{id:true}}),
    tx.postingRule.findFirst({where:{...entity,sourceType:'PURCHASE_INVOICE',postingPurpose:'PRIMARY',status:'ACTIVE',effectiveFrom:{lte:now},AND:[{OR:[{branchId:null},{branchId:q.branchId}]},{OR:[{effectiveUntil:null},{effectiveUntil:{gt:now}}]}]},select:{id:true}})
  ])
  const needsSetup = !payable?.ledgerAccountId || !period || !primaryRule
  if (needsSetup && !setup.accounting) throw new PurchaseStageFault('SETUP_REQUIRED','PURCHASE_ACCOUNTING_SETUP_REQUIRED')
  onStage('warehouse-validation')
  for(const id of groups.keys())if(!await tx.warehouse.findFirst({where:{...where,id,status:'ACTIVE',archivedAt:null,allowReceiving:true,allowPurchaseReceiving:true,isVirtualWarehouse:false,isQuarantineWarehouse:false,requireLocationTracking:false,requireBinTracking:false},select:{id:true}}))throw new RpcFault('INVALID_REQUEST')
  onStage('order-create')
  const order = await createDraftOrder(tx, actor, draft, sensitive, signature)
  onStage('order-confirm')
  const approved = await transitionPurchaseOrder(tx, actor, { ...scope, orderId: order.id,
    version: order.version, action: 'CONFIRM_LOCAL' }, sensitive)
  if (approved.status !== 'APPROVED' || approved.id !== order.id || approved.supplierPartyId !== q.supplierPartyId ||
    approved.receivingWarehouseId !== warehouseId || approved.lines.length !== q.lines.length) throw new RpcFault('CONFLICT')
  onStage('receipt-post-stock')
  const receipts:{id:string;code:string;warehouseId:string}[]=[]
  for(const [id,group] of groups){
    const lineKeys=new Set(group.map(line=>line.lineKey))
    const receipt=await createGoodsReceiptDraft(tx,actor,{...scope,purchaseOrderId:order.id,warehouseId:id,idempotencyKey:receiptKey(id),confirmGoodAndPost:true,
      lines:approved.lines.filter(line=>lineKeys.has(line.lineKey)).map(line=>({lineKey:line.lineKey,purchaseOrderLineId:line.id,physicallyReceivedQuantityScaled:line.orderedQuantityScaled}))},sensitive)
    if(receipt.status!=='POSTED'||receipt.purchaseOrderId!==order.id||receipt.warehouseId!==id||receipt.expectedLineCount!==group.length)throw new RpcFault('CONFLICT')
    receipts.push({id:receipt.id,code:receipt.receiptCode,warehouseId:id})
  }
  const receipt=receipts[0]
  if (needsSetup) {
    onStage('purchase-accounting-setup')
    const setupScope={...scope,goodsReceiptId:receipt.id}
    const setupNow=new Date()
    const preview=await preparePurchaseAccounting(tx,actor,{...setupScope,action:'PREVIEW'},setup.sensitive,setupNow)
    // Do not automatically enable an existing period or open an existing draft fiscal year.
    if(preview.actions.some(action=>action==='ENABLE_PERIOD'||action==='OPEN_FISCAL_YEAR'))
      throw new PurchaseStageFault('SETUP_REQUIRED','EXISTING_PERIOD_REQUIRES_EXPLICIT_APPROVAL')
    if(preview.actions.length) await preparePurchaseAccounting(tx,actor,{...setupScope,action:'APPLY',fingerprint:preview.fingerprint,confirmed:true},setup.sensitive,setupNow)
  }
  onStage('invoice-create')
  const invoice = await createPurchaseInvoiceFromPostedReceipt(tx, actor, { ...scope,
    goodsReceiptId: receipt.id, idempotencyKey: ids.invoice, description: q.description ?? null,
    ...(input.discountBasisPoints ? { discountBasisPoints: input.discountBasisPoints } : {}), ...(input.labor ? { labor: input.labor } : {}) }, sensitive,receipts.slice(1).map(row=>row.id))
  if (invoice.lines.some(line => line.taxMinor !== '0')) throw new RpcFault('INVALID_REQUEST')
  onStage('invoice-confirm')
  const confirmed = await confirmLocalPurchaseInvoice(tx, actor, { ...scope, invoiceId: invoice.id,
    version: invoice.version, confirmed: true }, sensitive)
  if (confirmed.status !== 'APPROVED') throw new RpcFault('CONFLICT')
  onStage('invoice-post-accounting')
  const posted = await postPurchaseInvoice(tx, actor, { ...scope, invoiceId: confirmed.id,
    version: confirmed.version, confirmed: true }, sensitive, !!input.labor)
  if (posted.status !== 'POSTED' || !posted.journalCode || posted.id !== confirmed.id ||
    posted.purchaseOrderId !== order.id || posted.goodsReceiptId !== receipt.id ||
    posted.supplierPartyId !== q.supplierPartyId || posted.expectedLineCount !== q.lines.length ||
    posted.currencyTotals.length !== 1) throw new RpcFault('CONFLICT')
  let initialPayment: DirectPurchasePaymentResult | undefined
  if (input.payment) {
    onStage('settlement-read')
    const paymentScope = { ...scope, invoiceId: posted.id }
    await requireSettlementScope(tx, actor, paymentScope)
    let settlement = await loadSettlementInvoice(tx, actor, paymentScope)
    if (settlement.paid !== 0n || !matchesDirectPurchasePaymentTotal(input.payment, settlement.total.toString()))
      throw new RpcFault('INVALID_REQUEST')
    onStage('settlement-configuration')
    let config = await settlementConfiguration(tx, settlement, new Date(), false)
    if (config.blocker === 'RULES_NOT_READY' && setup.settlement) {
      const setupNow=new Date()
      const preview=await prepareSettlement(tx,actor,{...paymentScope,action:'PREVIEW'},setupNow)
      if(preview.actions.length)await prepareSettlement(tx,actor,{...paymentScope,action:'APPLY',fingerprint:preview.fingerprint,confirmed:true},setupNow)
      settlement=await loadSettlementInvoice(tx,actor,paymentScope)
      config=await settlementConfiguration(tx,settlement,new Date(),false)
    }
    if (config.blocker !== null) throw new PurchaseStageFault('SETUP_REQUIRED',config.blocker)
    if (BigInt(input.payment.amountMinor)>config.available) throw new PurchaseStageFault('INVALID_REQUEST','INSUFFICIENT_CASH')
    onStage('settlement-post')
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
  onStage('result-verification')
  if (!isMatchingDirectPurchase(value, input)) throw new RpcFault('CONFLICT')
  return value
}

export async function executeDirectPurchase(context: RpcContext, input: DirectPurchaseRequest): Promise<DirectPurchaseResult> {
  if (!isDirectPurchaseRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
  const { legalEntityId, branchId } = input.order
  let stage='authorization'
  try {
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
  async function mayAuthorize(checks: (()=>Promise<PurchasingActor>)[]): Promise<boolean> {
    try { return (await Promise.all(checks.map(check=>check()))).every(other=>sameActor(actor,other)) }
    catch(error) { if(error instanceof RpcFault && error.code==='ACCESS_DENIED')return false; throw error }
  }
  // These do not grant new privileges; they only determine whether existing setup
  // operations may be executed in the same transaction.
  const accountManage=()=>authorizeAccounting(context,ACCOUNTING_PERMISSIONS.ACCOUNTS_MANAGE,legalEntityId)
  const allowForeignLedgerSetup=await mayAuthorize([accountManage])
  const accounting=allowForeignLedgerSetup&&await mayAuthorize([
    ()=>authorizeAccounting(context,ACCOUNTING_PERMISSIONS.PERIODS_MANAGE,legalEntityId),
    ()=>authorizePartiesOperation(context,PARTIES_PERMISSIONS.MANAGE)])
  const setupSensitive=accounting&&sensitive&&await mayAuthorize([
    ()=>authorizePartiesOperation(context,PARTIES_PERMISSIONS.SENSITIVE_VIEW),
    ()=>authorizePartiesOperation(context,PARTIES_PERMISSIONS.SENSITIVE_MANAGE)])
  const settlement=!!input.payment&&allowForeignLedgerSetup&&await mayAuthorize([()=>authorizePaymentMethodManage(context)])
  stage='transaction'
  return await db.$transaction(tx => executeDirectPurchaseTransaction(tx, actor, input, sensitive,allowForeignLedgerSetup,
      {accounting,sensitive:setupSensitive,settlement},next=>{stage=next}),
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 45000 })
  } catch (error: unknown) {
    console.error('[MetaBase] Purchase direct failed:', {requestId:context.requestId,stage,
      code:error instanceof RpcFault?error.code:error instanceof Prisma.PrismaClientKnownRequestError?error.code:'INTERNAL_ERROR',
      reason:error instanceof PurchaseStageFault?error.reason:undefined})
    return mapPurchaseInvoiceFailure(error)
  }
}

/** Read-only branch cash balance; independent of supplier, payment mode or draft state. */
export async function readDirectPurchaseCash(context: RpcContext, input: DirectPurchaseCashRequest): Promise<DirectPurchaseCashResult> {
  const actor=await authorizePayment(context,PAYMENTS_PERMISSIONS.CASH_VIEW,input.legalEntityId,input.branchId)
  const db=await connectDatabase()
  return db.$transaction(async (tx): Promise<DirectPurchaseCashResult>=>{
    const scope={tenantId:actor.tenantId,legalEntityId:input.legalEntityId,branchId:input.branchId}
    await requirePaymentsActiveDevice(tx,actor,input.legalEntityId,input.branchId)
    const snapshot=await readDashboardCashLedger(tx,scope,new Date())
    if(snapshot.status!=='READY')return {...input,status:'UNAVAILABLE',amountMinor:null}
    const value=snapshot.value.find(row=>row.currencyCode===input.currencyCode)
    return {...input,status:'READY',amountMinor:value?.amountMinor??'0'}
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:15000})
}
