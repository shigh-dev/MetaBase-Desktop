import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import {
  PARTY_CREDIT_TERM_METHODS,
  isPartyCreditTermListRequest,
  isCreatePartyCreditTermRequest,
  isUpdatePartyCreditTermRequest,
  isChangePartyCreditTermStatusRequest
} from '../../../shared/contracts/party-credit-terms'
import { PARTIES_PERMISSIONS } from './parties.permissions'
import { partyCreditTermsService } from './parties.credit-terms.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: PARTY_CREDIT_TERM_METHODS.LIST,
    access: 'session',
    policy: PARTIES_PERMISSIONS.SENSITIVE_VIEW,
    validate: isPartyCreditTermListRequest,
    handle: (context, request) => partyCreditTermsService.list(context, request)
  }),
  defineRpcOperation({
    method: PARTY_CREDIT_TERM_METHODS.CREATE,
    access: 'session',
    policy: PARTIES_PERMISSIONS.SENSITIVE_MANAGE,
    validate: isCreatePartyCreditTermRequest,
    handle: (context, request) => partyCreditTermsService.create(context, request)
  }),
  defineRpcOperation({
    method: PARTY_CREDIT_TERM_METHODS.UPDATE,
    access: 'session',
    policy: PARTIES_PERMISSIONS.SENSITIVE_MANAGE,
    validate: isUpdatePartyCreditTermRequest,
    handle: (context, request) => partyCreditTermsService.update(context, request)
  }),
  defineRpcOperation({
    method: PARTY_CREDIT_TERM_METHODS.STATUS,
    access: 'session',
    policy: PARTIES_PERMISSIONS.SENSITIVE_MANAGE,
    validate: isChangePartyCreditTermStatusRequest,
    handle: (context, request) => partyCreditTermsService.changeStatus(context, request)
  })
]

export default operations
