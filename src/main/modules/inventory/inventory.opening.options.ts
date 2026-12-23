// src/main/modules/inventory/inventory.opening.options.ts
import { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import {
  normalizeProductName,
  normalizeProductCode
} from '../../../shared/contracts/products'
import { normalizeMoneyDigits } from '../../../shared/contracts/money-input'
import { isInventoryOpeningOption } from '../../../shared/contracts/inventory-opening'
import type {
  InventoryOpeningOptionsRequest,
  InventoryOpeningOptionsResult
} from '../../../shared/contracts/inventory-opening'

import { suggestOpeningUnitCost, isOpeningScale } from '../../../shared/contracts/inventory-opening-fx'
import { readVerifiedWeightedAverageStock } from './inventory.weighted-average-cost.service'
import { resolvePriceQuote } from '../pricing/pricing.resolver'
import type { AuthorizedInventoryActor } from './inventory.permission-definitions'
import type { OpeningCostSuggestion } from '../../../shared/contracts/inventory-opening'
import { WEIGHTED_AVERAGE_MOVEMENT_TYPES } from '../../../shared/contracts/stock-movements'

type RawOption = {
  id: string
  name: string
  code: string
  unitId: string
  unitName: string
  unitCode: string
  quantityScale: number | bigint
  fractional: number | bigint | boolean
  step: string | null
}

export async function listOpeningOptions(
  tx: Prisma.TransactionClient,
  tenantId: string,
  input: InventoryOpeningOptionsRequest,
  direct: boolean,
  actor?: AuthorizedInventoryActor
): Promise<InventoryOpeningOptionsResult> {
  const {
    legalEntityId,
    branchId,
    warehouseId,
    page,
    pageSize
  } = input

  const term = input.search.trim()
  const name = normalizeProductName(term)
  const code = normalizeProductCode(normalizeMoneyDigits(term))

  const eligible = Prisma.sql`
    WITH eligible AS MATERIALIZED (
      SELECT
        p.id,
        p.name,
        p.code,
        u.id AS unitId,
        u.name AS unitName,
        u.code AS unitCode,
        a.quantityScale AS quantityScale,
        CASE
          WHEN p.allowFractionalQuantity = 1
            AND u.allowsFractionalQuantity = 1
            AND a.allowFractionalQuantity = 1
          THEN 1 ELSE 0
        END AS fractional,
        CAST(a.quantityStepScaled AS TEXT) AS step

      FROM Product p

      JOIN Unit u
        ON u.id = p.baseUnitId

      LEFT JOIN ProductVariant v
        ON v.tenantId = p.tenantId
        AND v.productId = p.id

      JOIN ProductUnit a
        ON a.tenantId = p.tenantId
        AND a.productId = p.id
        AND a.unitId = u.id
        AND a.unitOwnerKey = u.ownerKey
        AND a.status = 'ACTIVE'
        AND a.archivedAt IS NULL
        AND a.isStockUnit = 1
        AND (
          a.productVariantId IS NULL
          OR a.productVariantId = v.id
        )

      WHERE p.tenantId = ${tenantId}
        AND p.status = 'ACTIVE'
        AND p.archivedAt IS NULL
        AND p.kind = 'STOCK_ITEM'
        AND p.trackInventory = 1
        AND p.hasVariants = 0
        AND p.trackLots = 0
        AND p.trackSerialNumbers = 0
        AND p.requiresExpiryDate = 0
        AND p.isSystemProtected = 0

        AND u.status = 'ACTIVE'
        AND u.archivedAt IS NULL
        AND (
          u.tenantId IS NULL
          OR u.tenantId = p.tenantId
        )
        AND u.quantityScale BETWEEN 0 AND 18

        AND (
          (v.id IS NULL AND ${direct ? 1 : 0} = 1)
          OR (
            v.status = 'ACTIVE'
            AND v.archivedAt IS NULL
            AND (
              v.sourceKey IS NULL
              OR v.sourceKey <> 'METABASE:BASE_VARIANT_V1'
              OR (
                v.variantKey = 'BASE'
                AND v.isDefault = 1
              )
            )
          )
        )

        AND NOT EXISTS (
          SELECT 1
          FROM ProductVariant v2
          WHERE v2.tenantId = p.tenantId
            AND v2.productId = p.id
            AND v2.id <> v.id
        )

        AND (
          a.productVariantId IS NOT NULL
          OR NOT EXISTS (
            SELECT 1
            FROM ProductUnit e
            WHERE e.tenantId = p.tenantId
              AND e.productId = p.id
              AND e.unitId = u.id
              AND e.unitOwnerKey = u.ownerKey
              AND e.status = 'ACTIVE'
              AND e.archivedAt IS NULL
              AND e.isStockUnit = 1
              AND e.productVariantId = v.id
          )
        )

        AND (
          SELECT COUNT(*)
          FROM ProductUnit m
          WHERE m.tenantId = p.tenantId
            AND m.productId = p.id
            AND m.unitId = u.id
            AND m.unitOwnerKey = u.ownerKey
            AND m.status = 'ACTIVE'
            AND m.archivedAt IS NULL
            AND m.isStockUnit = 1
            AND (
              m.productVariantId IS NULL
              OR m.productVariantId = v.id
            )
        ) <= 2

        AND NOT EXISTS (
          SELECT 1
          FROM ProductUnit d
          WHERE d.tenantId = p.tenantId
            AND d.productId = p.id
            AND d.unitId = u.id
            AND d.unitOwnerKey = u.ownerKey
            AND d.status = 'ACTIVE'
            AND d.archivedAt IS NULL
            AND d.isStockUnit = 1
            AND d.productVariantId IS a.productVariantId
            AND d.id <> a.id
        )

        AND a.isBaseUnit = 1
        AND a.isDefaultStockUnit = 1
        AND a.quantityScale BETWEEN 0 AND u.quantityScale

        AND (
          a.quantityStepScaled IS NULL
          OR a.quantityStepScaled > 0
        )

        AND NOT EXISTS (
          SELECT 1
          FROM StockMovement m
          WHERE m.tenantId = p.tenantId
            AND m.legalEntityId = ${legalEntityId}
            AND m.branchId = ${branchId}
            AND m.warehouseId = ${warehouseId}
            AND m.productId = p.id
            AND (${direct ? 1 : 0} = 0 OR m.productVariantId <> v.id OR m.unitId <> u.id
              OR m.storageLocationId IS NOT NULL OR m.storageBinId IS NOT NULL
              OR m.lotId IS NOT NULL OR m.serialNumberId IS NOT NULL
              OR m.movementType NOT IN (${Prisma.join(WEIGHTED_AVERAGE_MOVEMENT_TYPES)}))
        )

        AND NOT EXISTS (
          SELECT 1
          FROM StockBalance b
          WHERE b.tenantId = p.tenantId
            AND b.legalEntityId = ${legalEntityId}
            AND b.branchId = ${branchId}
            AND b.warehouseId = ${warehouseId}
            AND b.productId = p.id
            AND (${direct ? 1 : 0} = 0 OR b.status <> 'CURRENT' OR b.productVariantId <> v.id
              OR b.unitId <> u.id OR b.storageLocationId IS NOT NULL OR b.storageBinId IS NOT NULL
              OR b.lotId IS NOT NULL OR b.sourceLedgerHash IS NOT NULL
              OR b.inventoryValueMinor IS NOT NULL OR b.valuationCurrencyCode IS NOT NULL
              OR b.valuationMethodSnapshot IS NOT NULL OR b.failureReasonCode IS NOT NULL
              OR b.sourceMovementCount < 0 OR b.sourceMovementCount >= 100000
              OR (b.sourceMovementCount = 0 AND (b.onHandQuantityScaled <> 0 OR b.lastMovementId IS NOT NULL
                OR b.lastMovementEventId IS NOT NULL OR b.lastMovementPostedAt IS NOT NULL OR b.sourceEventWatermark IS NOT NULL))
              OR b.damagedQuantityScaled <> 0 OR b.quarantinedQuantityScaled <> 0)
        )

        AND NOT EXISTS (
          SELECT 1
          FROM StockCountLine l

          JOIN StockCount c
            ON c.id = l.stockCountId
            AND c.tenantId = l.tenantId
            AND c.legalEntityId = l.legalEntityId
            AND c.branchId = l.branchId
            AND c.warehouseId = l.warehouseId

          WHERE l.tenantId = p.tenantId
            AND l.legalEntityId = ${legalEntityId}
            AND l.branchId = ${branchId}
            AND l.warehouseId = ${warehouseId}
            AND l.productId = p.id
            AND (c.status NOT IN ('CANCELLED', 'POSTED')
              OR (${direct ? 1 : 0} = 0 AND c.type = 'OPENING' AND c.status = 'POSTED'))
        )

        AND (
          ${term} = ''
          OR instr(p.normalizedName, ${name}) > 0
          OR instr(p.code, ${code}) > 0
        )
    )
  `

  type OptionResult = ({ total: string } & RawOption) | {
    total: string
    id: null
  }

  const result = await tx.$queryRaw<OptionResult[]>(
    Prisma.sql`
      ${eligible},
      totals AS (
        SELECT CAST(COUNT(*) AS TEXT) AS total FROM eligible
      ),
      paged AS (
        SELECT * FROM eligible
        ORDER BY name ASC, code ASC, id ASC
        LIMIT ${pageSize}
        OFFSET ${(page - 1) * pageSize}
      )
      SELECT paged.*, totals.total
      FROM totals
      LEFT JOIN paged ON 1 = 1
      ORDER BY paged.name ASC, paged.code ASC, paged.id ASC
    `
  )

  const total = Number(result[0]?.total)
  if (!Number.isSafeInteger(total) || total < 0 ||
    result.some(row => Number(row.total) !== total)) {
    throw new RpcFault('CONFLICT')
  }

  const rows: RawOption[] = result.flatMap(row => {
    if (row.id === null) return []
    const { total: _total, ...option } = row
    return [option]
  })

  const scope = {
    legalEntityId,
    branchId,
    warehouseId
  }

  const settings = direct && actor ? await tx.legalEntitySettings.findFirst({
    where: { tenantId, legalEntityId }, select: { functionalCurrencyCode: true, inventoryValuationMethod: true }
  }) : null
  const currency = settings?.inventoryValuationMethod === 'WEIGHTED_AVERAGE' ? await tx.currency.findFirst({
    where: { code: settings.functionalCurrencyCode, status: 'ACTIVE' }, select: { code: true, minorUnits: true }
  }) : null
  async function suggest(row: RawOption): Promise<OpeningCostSuggestion | null> {
    if (!actor || !currency || !isOpeningScale(currency.minorUnits)) return null
    const identity = { tenantId, ...scope, productId: row.id, unitId: row.unitId,
      storageLocationId: null, storageBinId: null, lotId: null }
    const balance = await tx.stockBalance.findFirst({ where: { ...identity, status: 'CURRENT' } })
    if (balance && balance.sourceMovementCount > 0n) {
      // Limit replay work in the picker: the posting path always verifies the complete ledger.
      if (row.code.toUpperCase() === term.toUpperCase() && balance.sourceMovementCount <= 500n) {
        try {
          const budget = Date.now() + 1000
          const history = await readVerifiedWeightedAverageStock(tx, actor, {
            ...identity, productVariantId: balance.productVariantId, conversionNumerator:'1', conversionDenominator:'1',
            effectiveAt: new Date().toISOString()
          }, () => { if (Date.now() > budget) throw new RpcFault('BUSY') })
          const unitCostMinor = suggestOpeningUnitCost(history.valueMinor, history.quantityScaled, history.quantityScale)
          if (unitCostMinor && history.currencyCode === currency.code)
            return { unitCostMinor, currencyCode: currency.code, minorUnits: currency.minorUnits, source:'STOCK_HISTORY' }
        } catch (error) {
          if (!(error instanceof RpcFault)) throw error
          if (error.code !== 'BUSY') return null
        }
      }
      const last = await tx.stockMovement.findFirst({ where: { ...identity, productVariantId: balance.productVariantId,
        serialNumberId: null, movementType: { in:['OPENING','PURCHASE_RECEIPT'] }, quantityDeltaScaled:{gt:0n},
        totalCostMinor:{gt:0n}, costCurrencyCode:currency.code, valuationMethodSnapshot:'WEIGHTED_AVERAGE' },
        orderBy:[{postedAt:'desc'},{id:'desc'}], select:{totalCostMinor:true,quantityDeltaScaled:true,quantityScale:true} })
      const unitCostMinor = last?.totalCostMinor == null ? null :
        suggestOpeningUnitCost(last.totalCostMinor,last.quantityDeltaScaled,last.quantityScale)
      if (unitCostMinor) return { unitCostMinor, currencyCode:currency.code, minorUnits:currency.minorUnits, source:'STOCK_HISTORY' }
    }
    const at = new Date()
    const lists = await tx.priceList.findMany({ where:{tenantId, type:'PURCHASE_REFERENCE',status:'ACTIVE',archivedAt:null,
      currencyCode:currency.code,customerGroupKey:null,contractReference:null,
      AND:[{OR:[{legalEntityId},{legalEntityId:null}]},{OR:[{effectiveFrom:null},{effectiveFrom:{lte:at}}]},
        {OR:[{effectiveUntil:null},{effectiveUntil:{gt:at}}]}],
      items:{some:{tenantId,productId:row.id,productVariantId:null,unitId:row.unitId,status:'ACTIVE',archivedAt:null,
        taxIncluded:false,effectiveFrom:{lte:at},OR:[{effectiveUntil:null},{effectiveUntil:{gt:at}}]}} },select:{id:true},take:2})
    if (lists.length !== 1) return null // do not guess among competing purchase lists
    const unit = await tx.unit.findUnique({where:{id:row.unitId},select:{ownerKey:true}})
    if (!unit) return null
    try {
      const quote = await resolvePriceQuote(tx,tenantId,{productId:row.id,productVariantId:null,unitId:row.unitId,
        unitOwnerKey:unit.ownerKey,currencyCode:currency.code,quantityScaled:(10n**BigInt(Number(row.quantityScale))).toString(),
        quantityScale:Number(row.quantityScale),at:at.toISOString(),legalEntityId,type:'PURCHASE_REFERENCE',priceListId:lists[0].id})
      if (!quote || quote.taxIncluded || BigInt(quote.subtotalMinor)<=0n) return null
      const unitCostMinor = quote.subtotalMinor
      return {unitCostMinor,currencyCode:currency.code,minorUnits:currency.minorUnits,source:'PURCHASE_REFERENCE'}
    } catch(error) { if(error instanceof RpcFault) return null; throw error }
  }
  const items = [] as Array<Omit<(typeof rows)[number], "quantityScale" | "fractional"> & typeof scope & { tenantId: string; quantityScale: number; fractional: boolean; suggestedCost: Awaited<ReturnType<typeof suggest>> }>
  for (const row of rows) items.push({
    ...row, ...scope, tenantId, quantityScale: Number(row.quantityScale),
    fractional: Number(row.fractional) === 1, suggestedCost: await suggest(row)
  })

  if (
    items.length !== Math.min(
      pageSize,
      Math.max(0, total - (page - 1) * pageSize)
    ) ||
    items.some(
      row => !isInventoryOpeningOption(row, scope, tenantId)
    ) ||
    new Set(items.map(row => row.id)).size !== items.length
  ) {
    throw new RpcFault('CONFLICT')
  }

  return {
    items,
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize)
  }
}
