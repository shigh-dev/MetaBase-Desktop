// src/main/modules/parties/parties.contacts.rpc.ts

import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'

import {
  PARTY_CONTACT_METHODS,
  isPartyContactListRequest,
  isCreatePartyContactRequest,
  isUpdatePartyContactRequest,
  isChangePartyContactStatusRequest
} from '../../../shared/contracts/party-contacts'

import { PARTIES_PERMISSIONS } from './parties.permissions'
import { partyContactsService } from './parties.contacts.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: PARTY_CONTACT_METHODS.LIST,
    access: 'session',
    policy: PARTIES_PERMISSIONS.VIEW,
    validate: isPartyContactListRequest,
    handle: (context, request) =>
      partyContactsService.list(context, request)
  }),

  defineRpcOperation({
    method: PARTY_CONTACT_METHODS.CREATE,
    access: 'session',
    policy: PARTIES_PERMISSIONS.MANAGE,
    validate: isCreatePartyContactRequest,
    handle: (context, request) =>
      partyContactsService.create(context, request)
  }),

  defineRpcOperation({
    method: PARTY_CONTACT_METHODS.UPDATE,
    access: 'session',
    policy: PARTIES_PERMISSIONS.MANAGE,
    validate: isUpdatePartyContactRequest,
    handle: (context, request) =>
      partyContactsService.update(context, request)
  }),

  defineRpcOperation({
    method: PARTY_CONTACT_METHODS.STATUS,
    access: 'session',
    policy: PARTIES_PERMISSIONS.MANAGE,
    validate: isChangePartyContactStatusRequest,
    handle: (context, request) =>
      partyContactsService.changeStatus(context, request)
  })
]

export default operations