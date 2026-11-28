// src/main/modules/tax/tax.policy-registration.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'

import {
  REGISTER_TAX_RULE,
  REGISTER_TAX_EXEMPTION,
  isRegisterTaxRuleRequest,
  isRegisterTaxExemptionRequest
} from '../../../shared/contracts/tax-policy-entry'

import { TAX_PERMISSIONS } from './tax.permissions'
import { taxRulesService } from './tax.rules.service'
import { taxExemptionsService } from './tax.exemptions.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: REGISTER_TAX_RULE,
    access: 'session',
    policy: TAX_PERMISSIONS.RULES_MANAGE,
    validate: isRegisterTaxRuleRequest,
    handle: (context, payload) =>
      taxRulesService.register(context, payload)
  }),
  defineRpcOperation({
    method: REGISTER_TAX_EXEMPTION,
    access: 'session',
    policy: TAX_PERMISSIONS.EXEMPTIONS_MANAGE,
    validate: isRegisterTaxExemptionRequest,
    handle: (context, payload) =>
      taxExemptionsService.register(context, payload)
  })
]

export default operations