// src/main/modules/products/products.center.rpc.ts
import { PRODUCT_CENTER_METHODS as M, isProductCenterListRequest, isProductCenterDetailRequest, isProductCenterCreateRequest, isProductCenterHistoryRequest, isProductCenterMinimumRequest } from '../../../shared/contracts/product-center'
import { isPriceSheetRequest } from '../../../shared/contracts/pricing/product-price-sheet'
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import { pricingSheetService } from '../pricing/pricing.sheet.service'
import { PRODUCT_PERMISSIONS as P } from './products.permissions'
import { listCenterProducts, readCenterProduct } from './products.center.read'
import { createCenterProduct, setCenterMinimum } from './products.center.commands'
import { readCenterHistory } from './products.center.history'

export const productCenterOperations = [
  defineRpcOperation({ method: M.LIST, access: 'session', policy: P.VIEW, validate: isProductCenterListRequest, handle: listCenterProducts }),
  defineRpcOperation({ method: M.DETAIL, access: 'session', policy: P.VIEW, validate: isProductCenterDetailRequest, handle: readCenterProduct }),
  defineRpcOperation({ method: M.CREATE, access: 'session', policy: P.MANAGE, validate: isProductCenterCreateRequest, handle: createCenterProduct }),
  defineRpcOperation({ method: M.HISTORY, access: 'session', policy: P.VIEW, validate: isProductCenterHistoryRequest, handle: readCenterHistory }),
  defineRpcOperation({ method: M.MINIMUM, access: 'session', policy: P.MANAGE, validate: isProductCenterMinimumRequest, handle: setCenterMinimum }),
  defineRpcOperation({ method: M.PRICES, access: 'session', policy: P.VIEW, validate: isPriceSheetRequest, handle: (context, request) => pricingSheetService.read(context, request) })
]
