export const FILE_PATH = 'src/main/modules/tax/tax.rules.rpc.ts' as const

import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import {
  TAX_METHODS, isTaxRuleListRequest, isCreateTaxRuleRequest,
  isUpdateTaxRuleRequest, isChangeTaxRuleStatusRequest
} from '../../../shared/contracts/tax'
import { TAX_PERMISSIONS } from './tax.permissions'
import { taxRulesService } from './tax.rules.service'
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: TAX_METHODS.RULES_LIST, access: 'session',
    policy: TAX_PERMISSIONS.RULES_VIEW, validate: isTaxRuleListRequest,
    handle: (context, payload) => taxRulesService.list(context, payload) }),
  defineRpcOperation({ method: TAX_METHODS.RULES_CREATE, access: 'session',
    policy: TAX_PERMISSIONS.RULES_MANAGE, validate: isCreateTaxRuleRequest,
    handle: (context, payload) => taxRulesService.create(context, payload) }),
  defineRpcOperation({ method: TAX_METHODS.RULES_UPDATE, access: 'session',
    policy: TAX_PERMISSIONS.RULES_MANAGE, validate: isUpdateTaxRuleRequest,
    handle: (context, payload) => taxRulesService.update(context, payload) }),
  defineRpcOperation({ method: TAX_METHODS.RULES_STATUS, access: 'session',
    policy: TAX_PERMISSIONS.RULES_MANAGE, validate: isChangeTaxRuleStatusRequest,
    handle: (context, payload) => taxRulesService.changeStatus(context, payload) })
]
export default operations
