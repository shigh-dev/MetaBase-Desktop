export const FILE_PATH = 'src/main/modules/tax/tax.calculate.rpc.ts' as const

import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import { TAX_METHODS, isTaxCalculateRequest } from '../../../shared/contracts/tax'
import { TAX_PERMISSIONS } from './tax.permissions'
import { taxCalculator } from './tax.calculator'
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: TAX_METHODS.CALCULATE, access: 'session',
    policy: TAX_PERMISSIONS.CALCULATE, validate: isTaxCalculateRequest,
    handle: (context, payload) => taxCalculator.calculate(context, payload) })
]
export default operations
