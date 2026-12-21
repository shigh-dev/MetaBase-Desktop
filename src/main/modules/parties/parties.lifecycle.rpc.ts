import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import {
  PARTY_LIFECYCLE_METHODS,
  isPartyLifecycleGetRequest,
  isPartyVerificationRequest,
  isPartyArchiveRequest,
  isPartyMergeRequest
} from '../../../shared/contracts/party-lifecycle'
import { PARTIES_PERMISSIONS } from './parties.permissions'
import { partyLifecycleService } from './parties.lifecycle.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: PARTY_LIFECYCLE_METHODS.DELETE,
    access: 'session',
    policy: PARTIES_PERMISSIONS.SENSITIVE_MANAGE,
    validate: isPartyArchiveRequest,
    handle: (context, request) => partyLifecycleService.deleteCustomer(context, request)
  }),
  defineRpcOperation({
    method: PARTY_LIFECYCLE_METHODS.GET,
    access: 'session',
    policy: PARTIES_PERMISSIONS.SENSITIVE_VIEW,
    validate: isPartyLifecycleGetRequest,
    handle: (context, request) => partyLifecycleService.get(context, request)
  }),
  defineRpcOperation({
    method: PARTY_LIFECYCLE_METHODS.VERIFICATION,
    access: 'session',
    policy: PARTIES_PERMISSIONS.SENSITIVE_MANAGE,
    validate: isPartyVerificationRequest,
    handle: (context, request) => partyLifecycleService.verification(context, request)
  }),
  defineRpcOperation({
    method: PARTY_LIFECYCLE_METHODS.ARCHIVE,
    access: 'session',
    policy: PARTIES_PERMISSIONS.SENSITIVE_MANAGE,
    validate: isPartyArchiveRequest,
    handle: (context, request) => partyLifecycleService.archive(context, request)
  }),
  defineRpcOperation({
    method: PARTY_LIFECYCLE_METHODS.MERGE,
    access: 'session',
    policy: PARTIES_PERMISSIONS.SENSITIVE_MANAGE,
    validate: isPartyMergeRequest,
    handle: (context, request) => partyLifecycleService.merge(context, request)
  })
]

export default operations
