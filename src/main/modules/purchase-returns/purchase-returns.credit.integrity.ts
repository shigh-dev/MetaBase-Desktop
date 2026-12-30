// src/main/modules/purchase-returns/purchase-returns.credit.integrity.ts
import { createHash } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'

type ReturnDocument = Prisma.PurchaseReturnGetPayload<{ include: { lines: true } }>

export interface ReturnStockCostRow {
  readonly movementId:string
  readonly lineKey:string
  readonly totalCostMinor:string
  readonly currencyCode:string
}

export function purchaseReturnCostDigest(rows: readonly ReturnStockCostRow[]):string {
  return createHash('sha256').update(JSON.stringify([...rows].sort((a,b)=>a.movementId.localeCompare(b.movementId))
    .map(r=>[r.movementId,r.lineKey,r.totalCostMinor,r.currencyCode])),'utf8').digest('hex')
}

export interface PostedReturnStockEvidence {
  readonly movementIds: readonly string[]
  /** Null is the legacy uncosted physical return; never mix the two modes. */
  readonly totalCostMinor: bigint|null
  readonly currencyCode: string|null
  readonly perLineCost: ReadonlyMap<string,bigint>
  readonly costDigest: string|null
}

export async function readPostedPurchaseReturnStockEvidence(
  tx: Prisma.TransactionClient, document: ReturnDocument
): Promise<PostedReturnStockEvidence|null> {
  if (document.status !== 'POSTED' || !document.postedAt ||
    document.postedLineCount !== document.lines.length ||
    document.lines.length < 1 || document.lines.length > 100 ||
    document.expectedLineCount !== document.lines.length ||
    document.sourceEventId !== document.id ||
    document.lines.some((line) => line.status !== 'POSTED' || !line.postedAt)) {
    return null
  }
  const rows = await tx.stockMovement.findMany({ where: {
    tenantId: document.tenantId, legalEntityId: document.legalEntityId,
    branchId: document.branchId, sourceType: 'PURCHASE_RETURN',
    sourceDocumentId: document.id
  }, select: { id:true, totalCostMinor:true,costCurrencyCode:true,valuationMethodSnapshot:true,unitCostScaled:true,unitCostScale:true,sourceLineKey: true, sourceEventId: true, movementIndex: true,
    movementType: true, purchaseReturnId: true, purchaseInvoiceId: true,
    warehouseId: true, productId: true, productVariantId: true,
    unitId: true, quantityDeltaScaled: true, baseQuantityDeltaScaled: true,
    quantityScale: true, baseQuantityScale: true, conversionNumerator: true, conversionDenominator: true, sourceAggregateVersion: true },
  take: 101 })
  if (rows.length !== document.lines.length) return null
  const movements = new Map(rows.map((row) => [row.sourceLineKey, row]))
  if (movements.size !== document.lines.length) return null
  if(!document.lines.every((line) => {
    const row = movements.get(line.lineKey)
    return row !== undefined && row.sourceEventId === document.id &&
      row.movementIndex === 0 && row.movementType === 'PURCHASE_RETURN_ISSUE' &&
      row.purchaseReturnId === document.id &&
      row.purchaseInvoiceId === document.originalPurchaseInvoiceId &&
      row.warehouseId === line.warehouseId && row.productId === line.productId &&
      row.productVariantId === line.productVariantId && row.unitId === line.unitId &&
      row.quantityDeltaScaled === 0n - line.returnedQuantityScaled &&
      row.baseQuantityDeltaScaled === 0n - line.returnedBaseQuantityScaled &&
      row.quantityScale === line.quantityScale &&
      row.baseQuantityScale === line.baseQuantityScale &&
      row.conversionNumerator === line.conversionNumerator && row.conversionDenominator === line.conversionDenominator &&
      row.sourceAggregateVersion === document.version
  }))return null
  const movementIds=rows.map(row=>row.id)
  const legacy=rows.every(r=>r.totalCostMinor===null&&r.costCurrencyCode===null&&r.valuationMethodSnapshot===null&&r.unitCostScaled===null&&r.unitCostScale===null)
  if(legacy)return {movementIds,totalCostMinor:null,currencyCode:null,perLineCost:new Map(),costDigest:null}
  const currencyCode=rows[0]?.costCurrencyCode
  if(!currencyCode||rows.some(r=>r.totalCostMinor===null||r.totalCostMinor<0n||
    r.costCurrencyCode!==currencyCode||r.valuationMethodSnapshot!=='WEIGHTED_AVERAGE'||
    r.unitCostScaled!==null||r.unitCostScale!==null))return null
  const perLineCost=new Map(rows.map(r=>[r.sourceLineKey,r.totalCostMinor!]))
  const totalCostMinor=[...perLineCost.values()].reduce((sum,value)=>sum+value,0n)
  if(totalCostMinor>9223372036854775807n)return null
  const costDigest=purchaseReturnCostDigest(rows.map(r=>({movementId:r.id,lineKey:r.sourceLineKey,totalCostMinor:r.totalCostMinor!.toString(),currencyCode})))
  return {movementIds,totalCostMinor,currencyCode,perLineCost,costDigest}
}

export async function verifyPostedPurchaseReturnStockEvidence(
  tx: Prisma.TransactionClient, document: ReturnDocument
): Promise<boolean> {
  return (await readPostedPurchaseReturnStockEvidence(tx,document))!==null
}
