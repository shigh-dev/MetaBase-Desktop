// src/main/modules/pricing/pricing.changes.rpc.ts
// Automatically collected by the feature-local pricing.module.ts glob.

import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import {
  PRICING_METHODS,
  isPriceChangeListRequest
} from '../../../shared/contracts/pricing'
import { PRICING_PERMISSIONS } from './pricing.permissions'
import { pricingChangesService } from './pricing.changes.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: PRICING_METHODS.CHANGES_LIST,
    access: 'session',
    policy: PRICING_PERMISSIONS.CHANGES_VIEW,
    validate: isPriceChangeListRequest,
    handle: (context, request) => pricingChangesService.list(context, request)
  })
]

export default operations
