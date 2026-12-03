// src/main/modules/pricing/pricing.sheet.rpc.ts

import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PRICE_SHEET_METHODS, isPriceSheetOptionsRequest, isPriceSheetRequest, isPriceSheetPrintRequest } from '../../../shared/contracts/pricing/product-price-sheet'
import { PRICING_PERMISSIONS } from './pricing.permissions'
import { pricingSheetService } from './pricing.sheet.service'
import { printPriceSheet } from './pricing.sheet.print'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: PRICE_SHEET_METHODS.LISTS, access: 'session', policy: PRICING_PERMISSIONS.VIEW,
    validate: isPriceSheetOptionsRequest, handle: (context, request) => pricingSheetService.lists(context, request) }),
  defineRpcOperation({ method: PRICE_SHEET_METHODS.READ, access: 'session', policy: PRICING_PERMISSIONS.VIEW,
    validate: isPriceSheetRequest, handle: (context, request) => pricingSheetService.read(context, request) }),
  defineRpcOperation({ method: PRICE_SHEET_METHODS.PRINT, access: 'session', policy: PRICING_PERMISSIONS.VIEW,
    validate: isPriceSheetPrintRequest, handle: printPriceSheet })
]
export default operations
