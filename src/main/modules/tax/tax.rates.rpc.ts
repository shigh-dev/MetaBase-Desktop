// src/main/modules/tax/tax.rates.rpc.ts
// Discovered automatically by tax.module.ts, no central registration changes.
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import {
  TAX_METHODS,
  isTaxRateListRequest, isCreateTaxRateRequest,
  isUpdateTaxRateRequest, isChangeTaxRateStatusRequest,
  isTaxRateRuleOptionsRequest
} from '../../../shared/contracts/tax'
import { TAX_PERMISSIONS } from './tax.permissions'
import { taxRatesService } from './tax.rates.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: TAX_METHODS.RATES_LIST, access: 'session',
    policy: TAX_PERMISSIONS.RATES_VIEW, validate: isTaxRateListRequest,
    handle: (context, request) => taxRatesService.list(context, request) }),
  defineRpcOperation({ method: TAX_METHODS.RATES_RULE_OPTIONS, access: 'session',
    policy: TAX_PERMISSIONS.RATES_VIEW, validate: isTaxRateRuleOptionsRequest,
    handle: (context, request) => taxRatesService.ruleOptions(context, request) }),
  defineRpcOperation({ method: TAX_METHODS.RATES_CREATE, access: 'session',
    policy: TAX_PERMISSIONS.RATES_MANAGE, validate: isCreateTaxRateRequest,
    handle: (context, request) => taxRatesService.create(context, request) }),
  defineRpcOperation({ method: TAX_METHODS.RATES_UPDATE, access: 'session',
    policy: TAX_PERMISSIONS.RATES_MANAGE, validate: isUpdateTaxRateRequest,
    handle: (context, request) => taxRatesService.update(context, request) }),
  defineRpcOperation({ method: TAX_METHODS.RATES_STATUS, access: 'session',
    policy: TAX_PERMISSIONS.RATES_MANAGE, validate: isChangeTaxRateStatusRequest,
    handle: (context, request) => taxRatesService.changeStatus(context, request) })
]
export default operations
