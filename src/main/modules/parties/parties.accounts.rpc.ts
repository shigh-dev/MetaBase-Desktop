// src/main/modules/parties/parties.accounts.rpc.ts

import { defineRpcOperation } from '../../platform/ipc/rpc-router'

import type { RpcOperation } from '../../platform/ipc/rpc-router'

import {
  PARTY_ACCOUNT_METHODS,
  isPartyAccountListRequest,
  isPartyAccountOptionsRequest,
  isCreatePartyAccountRequest,
  isUpdatePartyAccountRequest,
  isChangePartyAccountStatusRequest
} from '../../../shared/contracts/party-accounts'

import { PARTIES_PERMISSIONS } from './parties.permissions'
import { partyAccountsService } from './parties.accounts.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: PARTY_ACCOUNT_METHODS.OPTIONS,
    access: 'session',
    policy: PARTIES_PERMISSIONS.SENSITIVE_VIEW,
    validate: isPartyAccountOptionsRequest,

    handle: (context, request) =>
      partyAccountsService.options(context, request)
  }),

  defineRpcOperation({
    method: PARTY_ACCOUNT_METHODS.LIST,
    access: 'session',
    policy: PARTIES_PERMISSIONS.SENSITIVE_VIEW,
    validate: isPartyAccountListRequest,

    handle: (context, request) =>
      partyAccountsService.list(context, request)
  }),

  defineRpcOperation({
    method: PARTY_ACCOUNT_METHODS.CREATE,
    access: 'session',
    policy: PARTIES_PERMISSIONS.SENSITIVE_MANAGE,
    validate: isCreatePartyAccountRequest,

    handle: (context, request) =>
      partyAccountsService.create(context, request)
  }),

  defineRpcOperation({
    method: PARTY_ACCOUNT_METHODS.UPDATE,
    access: 'session',
    policy: PARTIES_PERMISSIONS.SENSITIVE_MANAGE,
    validate: isUpdatePartyAccountRequest,

    handle: (context, request) =>
      partyAccountsService.update(context, request)
  }),

  defineRpcOperation({
    method: PARTY_ACCOUNT_METHODS.STATUS,
    access: 'session',
    policy: PARTIES_PERMISSIONS.SENSITIVE_MANAGE,
    validate: isChangePartyAccountStatusRequest,

    handle: (context, request) =>
      partyAccountsService.changeStatus(context, request)
  })
]

export default operations