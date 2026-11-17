import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import {
  PRODUCT_FISCAL_METHODS,
  isProductFiscalGetRequest,
  isProductFiscalSetRequest
} from '../../../shared/contracts/product-fiscal'
import { TAX_PERMISSIONS } from './tax.permissions'
import { taxProductFiscalService } from './tax.product-fiscal.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: PRODUCT_FISCAL_METHODS.GET,
    access: 'session',
    policy: TAX_PERMISSIONS.CATEGORIES_VIEW,
    validate: isProductFiscalGetRequest,
    handle: (context, payload) => taxProductFiscalService.get(context, payload)
  }),
  defineRpcOperation({
    method: PRODUCT_FISCAL_METHODS.SET,
    access: 'session',
    policy: TAX_PERMISSIONS.CATEGORIES_VIEW,
    validate: isProductFiscalSetRequest,
    handle: (context, payload) => taxProductFiscalService.set(context, payload)
  })
]

export default operations
