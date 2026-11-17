import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import {
  PRODUCT_FISCAL_METHODS,
  isProductFiscalPreviewRequest
} from '../../../shared/contracts/product-fiscal'
import { PRICING_PERMISSIONS } from './pricing.permissions'
import { pricingFiscalService } from './pricing.fiscal.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: PRODUCT_FISCAL_METHODS.PREVIEW,
    access: 'session',
    policy: PRICING_PERMISSIONS.QUOTE,
    validate: isProductFiscalPreviewRequest,
    handle: (context, payload) => pricingFiscalService.preview(context, payload)
  })
]

export default operations
