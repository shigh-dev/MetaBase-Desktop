// src/main/modules/purchasing/purchasing.invoices.workflow.ts
import { createHash } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { CreatePurchaseInvoiceFromReceiptRequest, ConfirmLocalPurchaseInvoiceRequest } from
  '../../../shared/contracts/purchase-invoices'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { verifyPurchaseOrderScope, verifyPurchaseSupplier } from
  './purchasing.orders.eligibility'
import { verifyPostedReceiptForInvoice } from './purchasing.invoices.eligibility'
import { calculatePurchaseInvoiceTotals, purchaseLineDiscount } from './purchasing.invoices.totals'
import type { EligibleInvoiceSource, InvoiceSourceLine } from './purchasing.invoices.eligibility'
import type { PurchaseInvoiceMoneyLine } from './purchasing.invoices.totals'
import type { PurchaseInvoicePricingPreview } from '../../../shared/contracts/purchase-invoices'
import { isInvoiceLabor, laborAmount } from '../../../shared/contracts/invoice-labor'
import { INVENTORY_INT64_MAX } from '../../../shared/contracts/inventory-validation'
import { calculateTaxInTransaction } from '../tax/tax.calculator'
import { appendPurchaseInvoiceDraftAudit } from './purchasing.invoices.audit'
import { purchaseInvoiceRecord } from './purchasing.invoices.data'
import { inspectPurchaseInvoiceIntegrity, purchaseInvoiceFingerprint } from './purchasing.invoices.integrity'
import { appendPurchasingDocumentAudit } from './purchasing.documents.audit'
import { PurchaseStageFault } from './purchasing.policies'

export async function createPurchaseInvoiceFromPostedReceipt(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  request: CreatePurchaseInvoiceFromReceiptRequest,
  sensitiveRead: boolean, additionalReceiptIds:readonly string[]=[]
) {
  await verifyPurchaseOrderScope(tx, actor, request.legalEntityId, request.branchId)
  const receiptIds=[request.goodsReceiptId,...additionalReceiptIds]
  if(receiptIds.length>100||new Set(receiptIds).size!==receiptIds.length)throw new RpcFault('INVALID_REQUEST')
  const signature = createHash('sha256')
    .update(JSON.stringify(additionalReceiptIds.length?{...request,receiptIds}:request), 'utf8').digest('hex')
  const existing = await tx.purchaseInvoice.findFirst({ where: {
    tenantId: actor.tenantId, branchId: request.branchId,
    idempotencyKey: request.idempotencyKey
  }, include: { lines: true } })
  if (existing) {
    if (existing.legalEntityId !== request.legalEntityId ||
      existing.source !== 'GOODS_RECEIPT' ||
      existing.sourceEventId !== request.goodsReceiptId ||
      existing.sourceKey !== signature || existing.status !== 'DRAFT' ||
      existing.createdById !== actor.userId || existing.version !== 1) {
      throw new RpcFault('CONFLICT')
    }
    await verifyPurchaseSupplier(tx, actor, existing.supplierPartyId, sensitiveRead)
    return purchaseInvoiceRecord(existing)
  }
  const parts:EligibleInvoiceSource[]=[]
  for(const goodsReceiptId of receiptIds)parts.push(await verifyPostedReceiptForInvoice(tx,actor,{...request,goodsReceiptId},sensitiveRead))
  const source:EligibleInvoiceSource={...parts[0],lines:parts.flatMap(part=>part.lines)}
  if(parts.some(part=>part.order.id!==source.order.id||part.receipt.supplierPartyId!==source.receipt.supplierPartyId)||source.lines.length>100||new Set(source.lines.map(line=>line.receiptLine.lineKey)).size!==source.lines.length)throw new RpcFault('CONFLICT')
  const { receipt, order, supplierName } = source
  const now = new Date()
  const { preview, lines } = await pricePurchaseInvoice(tx, actor, request, source, now)
  if (!preview.canCreate) throw new RpcFault('INVALID_REQUEST')
  if (request.expectedPricingFingerprint && request.expectedPricingFingerprint !== preview.fingerprint) throw new RpcFault('CONFLICT')
  const totals = calculatePurchaseInvoiceTotals(lines.map<PurchaseInvoiceMoneyLine>(({ receiptLine, orderLine, amountMinor, discount, taxMinor, totalMinor }) => ({
    currencyCode: receiptLine.currencyCode,
    quantityScaled: receiptLine.acceptedQuantityScaled,
    quantityScale: receiptLine.quantityScale,
    unitPriceScaled: orderLine.unitPriceScaled,
    unitPriceScale: orderLine.unitPriceScale,
    grossMinor: amountMinor, taxMinor, discountMinor: discount,
    lineTotalMinor: totalMinor
  })), request.labor)
  const codes = await tx.$queryRaw<{ maximum: string }[]>(Prisma.sql`
    SELECT CAST(COALESCE(MAX(CAST(substr(invoiceCode, 4) AS INTEGER)), 0) AS TEXT) AS maximum
    FROM PurchaseInvoice WHERE tenantId = ${actor.tenantId}
      AND legalEntityId = ${request.legalEntityId} AND branchId = ${request.branchId}
      AND invoiceCode GLOB 'PI-*' AND length(substr(invoiceCode, 4)) BETWEEN 1 AND 12
      AND substr(invoiceCode, 4) NOT GLOB '*[^0-9]*'
  `)
  const maximum = codes[0]?.maximum
  if (typeof maximum !== 'string' || !/^\d{1,12}$/.test(maximum)) throw new RpcFault('CONFLICT')
  const next = BigInt(maximum) + 1n
  if (next > 999999999999n) throw new RpcFault('CONFLICT')
  const invoiceCode = `PI-${next.toString().padStart(6, '0')}`
  const created = await tx.purchaseInvoice.create({ data: {
    tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, supplierPartyId: order.supplierPartyId,
    purchaseOrderId: order.id, invoiceCode,
    supplierInvoiceNumber: request.supplierInvoiceNumber ?? null,
    supplierInvoiceDate: request.supplierInvoiceDate
      ? new Date(request.supplierInvoiceDate) : null,
    status: 'DRAFT', source: 'GOODS_RECEIPT',
    description: request.description ?? null,
    supplierNameSnapshot: supplierName,
    currencyTotalsSnapshot: totals.map((item) => ({ ...item })),
    laborFeeMinor: BigInt(request.labor?.amountMinor ?? '0'), laborFeeCurrencyCode: request.labor?.currencyCode ?? null,
    taxSummarySnapshot: lines.some(line => line.taxMinor > 0n) ? { format: 'PURCHASE_TAX_V1',
      discountBasisPoints: preview.discountBasisPoints, lines: lines.map(line => ({ receiptLineId: line.receiptLine.id, taxMinor: line.taxMinor.toString(),
        components: line.taxComponents.map(component => ({ ...component })) })) } :
      preview.discountBasisPoints ? { format: 'PURCHASE_DISCOUNT_V1', discountBasisPoints: preview.discountBasisPoints } : Prisma.DbNull,
    invoiceDate: now,
    requiresApproval: true, allowPartialPayment: true,
    allowPartialReceiving: order.allowPartialDelivery,
    isTaxIncluded: false, isSystemGenerated: false,
    expectedLineCount: lines.length, postedLineCount: 0,
    sourceEventId: receipt.id, sourceKey: signature,
    idempotencyKey: request.idempotencyKey,
    createdById: actor.userId, updatedById: actor.userId,
    originDeviceId: actor.deviceId
  } })
  const lineData: Prisma.PurchaseInvoiceLineCreateManyInput[] = lines.map(({ receiptLine, orderLine, amountMinor, discount, taxMinor, totalMinor }, index) => ({
      tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
      branchId: request.branchId, purchaseInvoiceId: created.id,
      purchaseOrderId: order.id, purchaseOrderLineId: orderLine.id,
      warehouseId: receiptLine.warehouseId,
      goodsReceiptId: receiptLine.goodsReceiptId, goodsReceiptLineId: receiptLine.id,
      priceSelectionMode:orderLine.priceSelectionMode,priceListIdSnapshot:orderLine.priceListIdSnapshot,priceListItemIdSnapshot:orderLine.priceListItemIdSnapshot,
      productId: receiptLine.productId,
      productVariantId: receiptLine.productVariantId,
      unitId: receiptLine.unitId, unitOwnerKey: receiptLine.unitOwnerKey,
      currencyCode: receiptLine.currencyCode,
      lineKey: receiptLine.lineKey, lineNumber: index + 1,
      status: 'DRAFT', productCodeSnapshot: receiptLine.productCodeSnapshot,
      productNameSnapshot: receiptLine.productNameSnapshot,
      variantKeySnapshot: receiptLine.variantKeySnapshot,
      variantNameSnapshot: receiptLine.variantNameSnapshot,
      unitCodeSnapshot: receiptLine.unitCodeSnapshot,
      unitNameSnapshot: receiptLine.unitNameSnapshot,
      isStockItem: true, requiresStockMovement: false,
      isTaxIncluded: false,
      quantityScale: receiptLine.quantityScale,
      baseQuantityScale: receiptLine.baseQuantityScale,
      invoicedQuantityScaled: receiptLine.acceptedQuantityScaled,
      invoicedBaseQuantityScaled: receiptLine.acceptedBaseQuantityScaled,
      receivedQuantityScaled: receiptLine.acceptedQuantityScaled,
      conversionNumerator: receiptLine.conversionNumerator,
      conversionDenominator: receiptLine.conversionDenominator,
      unitPriceScaled: orderLine.unitPriceScaled,
      unitPriceScale: orderLine.unitPriceScale,
      grossAmountMinor: amountMinor, discountMinor: discount,
      taxableAmountMinor: amountMinor - discount, taxMinor,
      lineTotalMinor: totalMinor,
      sourceLineReference: receiptLine.lineKey,
      createdById: actor.userId, updatedById: actor.userId,
      originDeviceId: actor.deviceId
  }))
  for (let offset = 0; offset < lineData.length; offset += 25) {
    const batch = lineData.slice(offset, offset + 25)
    const createdLines = await tx.purchaseInvoiceLine.createMany({ data: batch })
    if (createdLines.count !== batch.length) throw new RpcFault('CONFLICT')
  }
  const row = await tx.purchaseInvoice.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, id: created.id
  }, include: { lines: true } })
  if (!row || row.lines.length !== lines.length) throw new RpcFault('CONFLICT')
  await appendPurchaseInvoiceDraftAudit(tx, actor, {
    legalEntityId: request.legalEntityId, branchId: request.branchId,
    invoiceId: created.id, sourceReceiptId: receipt.id,
    invoiceLineCount: lines.length,
    totalsDigest: createHash('sha256').update(JSON.stringify(totals), 'utf8').digest('hex')
  })
  return purchaseInvoiceRecord(row)
}

export async function canConfirmLocalInvoice(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  scope: { id: string; legalEntityId: string; branchId: string }
): Promise<boolean> {
  const now = new Date()
  const [members, role, tenant, branch, pending] = await Promise.all([
    tx.userMembership.findMany({ where: { tenantId: actor.tenantId,
      status: { notIn: ['REVOKED', 'LEFT'] } }, take: 2,
      select: { id: true, userId: true, status: true, archivedAt: true, expiresAt: true } }),
    tx.role.findFirst({ where: { tenantId: actor.tenantId, ownerKey: actor.tenantId,
      code: 'OWNER', kind: 'TENANT', status: 'ACTIVE', archivedAt: null,
      isSystemProtected: true, isAssignable: false }, select: { id: true } }),
    tx.tenantSettings.findFirst({ where: { tenantId: actor.tenantId }, select: { allowOfflineOperation: true } }),
    tx.branchSettings.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId: scope.legalEntityId, branchId: scope.branchId }, select: { allowOfflinePurchases: true } }),
    tx.approvalRequest.findFirst({ where: { tenantId: actor.tenantId,
      resourceType: 'PURCHASE_INVOICE', resourceId: scope.id }, select: { id: true } })
  ])
  const member = members[0]
  if (members.length !== 1 || !member || member.id !== actor.membershipId ||
    member.userId !== actor.userId || member.status !== 'ACTIVE' || member.archivedAt !== null ||
    (member.expiresAt !== null && member.expiresAt <= now) || !role || pending ||
    !tenant?.allowOfflineOperation || !branch?.allowOfflinePurchases) return false
  return !!await tx.roleAssignment.findFirst({ where: {
    tenantId: actor.tenantId, membershipId: actor.membershipId, roleId: role.id,
    scope: 'TENANT', targetKey: `TENANT:${actor.tenantId}`, status: 'ACTIVE', revokedAt: null,
    validFrom: { lte: now }, OR: [{ validUntil: null }, { validUntil: { gt: now } }]
  }, select: { id: true } })
}

export async function confirmLocalPurchaseInvoice(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  request: ConfirmLocalPurchaseInvoiceRequest, sensitiveRead: boolean
) {
  await verifyPurchaseOrderScope(tx, actor, request.legalEntityId, request.branchId)
  const where = { tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, id: request.invoiceId }
  const invoice = await tx.purchaseInvoice.findFirst({ where, include: { lines: true } })
  if (!invoice) throw new RpcFault('INVALID_REQUEST')
  await verifyPurchaseSupplier(tx, actor, invoice.supplierPartyId, sensitiveRead)
  if (!await canConfirmLocalInvoice(tx, actor, invoice)) throw new RpcFault('ACCESS_DENIED')
  if (invoice.status === 'APPROVED' && invoice.version === request.version + 1 &&
    invoice.approvedById === actor.userId) {
    const report = await inspectPurchaseInvoiceIntegrity(tx, actor, invoice)
    if (!report.valid) throw new PurchaseStageFault('CONFLICT', report.issues.join(','))
    return purchaseInvoiceRecord(invoice)
  }
  if (request.confirmed !== true || invoice.status !== 'DRAFT' || invoice.version !== request.version ||
    invoice.version !== 1 || invoice.lines.some(line => line.version !== 1) ||
    invoice.submittedAt || invoice.rejectedAt || invoice.cancelledAt || invoice.voidedAt) throw new PurchaseStageFault('CONFLICT', 'INVOICE_DRAFT_STATE_INVALID')
  const report = await inspectPurchaseInvoiceIntegrity(tx, actor, invoice)
  if (!report.valid) throw new PurchaseStageFault(report.issues.includes('INVOICE_ACCOUNT_NOT_READY') ? 'SETUP_REQUIRED' : 'CONFLICT', report.issues.join(','))
  const fingerprint = purchaseInvoiceFingerprint(invoice)
  const now = new Date()
  const lines = await tx.purchaseInvoiceLine.updateMany({ where: {
    tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId, branchId: invoice.branchId,
    purchaseInvoiceId: invoice.id, status: 'DRAFT', version: 1, approvedAt: null, postedAt: null
  }, data: { status: 'APPROVED', approvedAt: now, updatedById: actor.userId, version: { increment: 1 } } })
  if (lines.count !== invoice.expectedLineCount) throw new RpcFault('CONFLICT')
  const changed = await tx.purchaseInvoice.updateMany({ where: { ...where,
    status: 'DRAFT', version: request.version, approvedAt: null, postedAt: null
  }, data: { status: 'APPROVED', requestedById: actor.userId, approvedById: actor.userId,
    submittedAt: now, approvedAt: now, approvalReference: `LOCAL_OWNER_INVOICE:${fingerprint}`,
    updatedById: actor.userId, version: { increment: 1 } } })
  if (changed.count !== 1) throw new RpcFault('CONFLICT')
  await appendPurchasingDocumentAudit(tx, actor, {
    legalEntityId: invoice.legalEntityId, branchId: invoice.branchId,
    actionCode: 'PURCHASE_INVOICE_CONFIRM_LOCAL', resourceType: 'PURCHASE_INVOICE',
    before: { id: invoice.id, status: 'DRAFT', version: invoice.version },
    after: { id: invoice.id, status: 'APPROVED', version: invoice.version + 1 },
    changedFields: ['status', 'version', 'approvalReference', 'approvedAt', 'lines'], lineFingerprint: fingerprint
  })
  const result = await tx.purchaseInvoice.findFirst({ where, include: { lines: true } })
  if (!result) throw new PurchaseStageFault('CONFLICT', 'CONFIRMED_INVOICE_MISSING')
  const verified = await inspectPurchaseInvoiceIntegrity(tx, actor, result)
  if (!verified.valid) throw new PurchaseStageFault('CONFLICT', verified.issues.join(','))
  return purchaseInvoiceRecord(result)
}

type Tx = Prisma.TransactionClient

interface PricedInvoiceSourceLine extends InvoiceSourceLine {
  readonly discount: bigint
  readonly taxMinor: bigint
  readonly withholdingMinor: bigint
  readonly totalMinor: bigint
  readonly taxComponents: readonly { taxRuleId: string; taxRateId: string | null; exemptionId: string | null; taxMinor: string }[]
}

interface PricedPurchaseInvoice {
  readonly preview: PurchaseInvoicePricingPreview
  readonly lines: readonly PricedInvoiceSourceLine[]
}

export async function pricePurchaseInvoice(tx: Tx, actor: PurchasingActor, request: CreatePurchaseInvoiceFromReceiptRequest,
  source: EligibleInvoiceSource, at: Date): Promise<PricedPurchaseInvoice> {
  const basisPoints = request.discountBasisPoints ?? 0
  const entity = await tx.legalEntity.findFirst({ where: { tenantId: actor.tenantId, id: request.legalEntityId,
    status: 'ACTIVE', archivedAt: null }, select: { countryCode: true } })
  if (!entity || !/^[A-Z]{2}$/.test(entity.countryCode)) throw new RpcFault('INVALID_REQUEST')
  const productIds = [...new Set(source.lines.map(row => row.receiptLine.productId))]
  const products = await tx.product.findMany({ where: { tenantId: actor.tenantId, id: { in: productIds },
    status: 'ACTIVE', archivedAt: null }, select: { id: true, taxCategoryId: true } })
  if (products.length !== productIds.length) throw new RpcFault('CONFLICT')
  const categories = [...new Set(products.flatMap(row => row.taxCategoryId ? [row.taxCategoryId] : []))]
  if (categories.length && await tx.taxRule.findFirst({ where: { tenantId: actor.tenantId,
    taxCategoryId: { in: categories }, countryCode: entity.countryCode, status: 'ACTIVE',
    transactionType: { in: ['PURCHASE', 'BOTH'] }, appliesToDomestic: true, effectiveFrom: { lte: at },
    AND: [{ OR: [{ legalEntityId: null }, { legalEntityId: request.legalEntityId }] },
      { OR: [{ productId: null }, { productId: { in: productIds } }] },
      { OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: at } }] },
      { OR: [{ regionCode: { not: null } }, { cityCode: { not: null } }, { jurisdictionCode: { not: null } }] }]
  }, select: { id: true } })) throw new RpcFault('INVALID_REQUEST')
  if (categories.length && await tx.taxExemption.findFirst({ where: { tenantId: actor.tenantId, status: 'ACTIVE',
    effectiveFrom: { lte: at }, AND: [
      { OR: [{ legalEntityId: null }, { legalEntityId: request.legalEntityId }] },
      { OR: [{ countryCode: null }, { countryCode: entity.countryCode }] },
      { OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: at } }] },
      { OR: [{ regionCode: { not: null } }, { jurisdictionCode: { not: null } }] },
      { OR: [{ partyId: null }, { partyId: source.order.supplierPartyId }] },
      { OR: [{ productId: null }, { productId: { in: productIds } }] },
      { OR: [{ taxCategoryId: null }, { taxCategoryId: { in: categories } }] }
    ] }, select: { id: true } })) throw new RpcFault('INVALID_REQUEST')
  const sums = new Map<string, { minorUnits: number; gross: bigint; discount: bigint; tax: bigint; withholding: bigint; total: bigint }>()
  const priced: PricedInvoiceSourceLine[] = []
  const taxByInput = new Map<string, Awaited<ReturnType<typeof calculateTaxInTransaction>>>()
  const taxAt = at.toISOString()
  for (const row of source.lines) {
    const line = row.receiptLine
    const discount = purchaseLineDiscount(row.amountMinor, basisPoints)
    const net = row.amountMinor - discount
    const taxKey = JSON.stringify([line.productId, line.unitId, line.currencyCode,
      net.toString(), line.acceptedQuantityScaled.toString(), line.quantityScale])
    let tax = taxByInput.get(taxKey)
    if (!tax) {
      tax = await calculateTaxInTransaction(tx, actor.tenantId, {
      productId: line.productId, partyId: source.order.supplierPartyId, legalEntityId: request.legalEntityId,
      currencyCode: line.currencyCode, amountMinor: net.toString(), quantityScaled: line.acceptedQuantityScaled.toString(),
      quantityScale: line.quantityScale, at: taxAt, transactionType: 'PURCHASE', movement: 'DOMESTIC',
      countryCode: entity.countryCode, regionCode: null, cityCode: null, jurisdictionCode: null, priceTaxIncluded: false
      }, line.unitId)
      taxByInput.set(taxKey, tax)
    }
    const added = BigInt(tax.totalTaxMinor), withheld = BigInt(tax.totalWithholdingMinor), total = BigInt(tax.payableAmountMinor)
    if (tax.currencyCode !== line.currencyCode || tax.netAmountMinor !== net.toString() || total !== net + added - withheld ||
      [added, withheld, total].some(v => v < 0n || v > INVENTORY_INT64_MAX)) throw new RpcFault('CONFLICT')
    if (added > 0n && (tax.lines.length > 100 || tax.lines.some(component => BigInt(component.taxMinor) > 0n &&
      (component.mechanism !== 'VAT' || component.inclusionMode !== 'EXCLUSIVE')) ||
      tax.lines.filter(component => component.mechanism !== 'WITHHOLDING').reduce((sum, component) => sum + BigInt(component.taxMinor), 0n) !== added))
      throw new RpcFault('INVALID_REQUEST')
    const taxComponents = tax.lines.filter(component => component.mechanism === 'VAT' && BigInt(component.taxMinor) > 0n)
      .map(component => ({ taxRuleId: component.taxRuleId, taxRateId: component.taxRateId, exemptionId: component.exemptionId, taxMinor: component.taxMinor }))
      .sort((a,b) => a.taxRuleId.localeCompare(b.taxRuleId) || (a.taxRateId ?? '').localeCompare(b.taxRateId ?? '') || (a.exemptionId ?? '').localeCompare(b.exemptionId ?? '') || a.taxMinor.localeCompare(b.taxMinor))
    const previous = sums.get(line.currencyCode) ?? { minorUnits: tax.currencyMinorUnits, gross: 0n, discount: 0n, tax: 0n, withholding: 0n, total: 0n }
    if (previous.minorUnits !== tax.currencyMinorUnits) throw new RpcFault('CONFLICT')
    const next = { minorUnits: previous.minorUnits, gross: previous.gross + row.amountMinor,
      discount: previous.discount + discount, tax: previous.tax + added, withholding: previous.withholding + withheld, total: previous.total + total }
    if ([next.gross, next.discount, next.tax, next.withholding, next.total].some(v => v > INVENTORY_INT64_MAX)) throw new RpcFault('INVALID_REQUEST')
    sums.set(line.currencyCode, next)
    priced.push({ ...row, discount, taxMinor: added, withholdingMinor: withheld, totalMinor: total, taxComponents })
  }
  if (request.labor && (!isInvoiceLabor(request.labor) || !sums.has(request.labor.currencyCode))) throw new RpcFault('INVALID_REQUEST')
  const currencies = [...sums.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([currencyCode, sum]) => {
    const fee = laborAmount(request.labor, currencyCode), total = sum.total + fee
    if (total > INVENTORY_INT64_MAX) throw new RpcFault('INVALID_REQUEST')
    return { currencyCode, minorUnits: sum.minorUnits, grossMinor: sum.gross.toString(), discountMinor: sum.discount.toString(), taxMinor: sum.tax.toString(), withholdingMinor: sum.withholding.toString(), totalMinor: total.toString(), ...(fee > 0n ? { laborFeeMinor: fee.toString() } : {}) }
  })
  if (!currencies.length || currencies.length > 2) throw new RpcFault('INVALID_REQUEST')
  const fingerprint = createHash('sha256').update(JSON.stringify([actor.tenantId, request.legalEntityId, request.branchId,
    request.goodsReceiptId, basisPoints, currencies, [...priced].sort((a,b) => a.receiptLine.id.localeCompare(b.receiptLine.id)).map(row => [
      row.receiptLine.id, row.amountMinor.toString(), row.discount.toString(), row.taxMinor.toString(), row.withholdingMinor.toString(), row.totalMinor.toString(), row.taxComponents
    ])])).digest('hex')
  const preview: PurchaseInvoicePricingPreview = { legalEntityId: request.legalEntityId, branchId: request.branchId,
    goodsReceiptId: request.goodsReceiptId, discountBasisPoints: basisPoints, fingerprint,
    canCreate: currencies.every(row => row.withholdingMinor === '0' && BigInt(row.totalMinor) > 0n), currencies }
  return { preview, lines: priced }
}
