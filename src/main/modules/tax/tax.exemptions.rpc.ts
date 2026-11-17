export const FILE_PATH = 'src/main/modules/tax/tax.exemptions.rpc.ts' as const

import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import {
  TAX_METHODS, isTaxExemptionListRequest, isCreateTaxExemptionRequest,
  isUpdateTaxExemptionRequest, isChangeTaxExemptionStatusRequest
} from '../../../shared/contracts/tax'
import { TAX_PERMISSIONS } from './tax.permissions'
import { taxExemptionsService } from './tax.exemptions.service'
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: TAX_METHODS.EXEMPTIONS_LIST, access: 'session',
    policy: TAX_PERMISSIONS.EXEMPTIONS_VIEW, validate: isTaxExemptionListRequest,
    handle: (context, payload) => taxExemptionsService.list(context, payload) }),
  defineRpcOperation({ method: TAX_METHODS.EXEMPTIONS_CREATE, access: 'session',
    policy: TAX_PERMISSIONS.EXEMPTIONS_MANAGE, validate: isCreateTaxExemptionRequest,
    handle: (context, payload) => taxExemptionsService.create(context, payload) }),
  defineRpcOperation({ method: TAX_METHODS.EXEMPTIONS_UPDATE, access: 'session',
    policy: TAX_PERMISSIONS.EXEMPTIONS_MANAGE, validate: isUpdateTaxExemptionRequest,
    handle: (context, payload) => taxExemptionsService.update(context, payload) }),
  defineRpcOperation({ method: TAX_METHODS.EXEMPTIONS_STATUS, access: 'session',
    policy: TAX_PERMISSIONS.EXEMPTIONS_MANAGE, validate: isChangeTaxExemptionStatusRequest,
    handle: (context, payload) => taxExemptionsService.changeStatus(context, payload) })
]
export default operations
