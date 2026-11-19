import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import {
  PARTY_ADDRESS_METHODS,
  isPartyAddressListRequest,
  isCreatePartyAddressRequest,
  isUpdatePartyAddressRequest,
  isChangePartyAddressStatusRequest
} from '../../../shared/contracts/party-addresses'
import { PARTIES_PERMISSIONS } from './parties.permissions'
import { partyAddressesService } from './parties.addresses.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: PARTY_ADDRESS_METHODS.LIST,
    access: 'session',
    policy: PARTIES_PERMISSIONS.VIEW,
    validate: isPartyAddressListRequest,
    handle: (context, request) => partyAddressesService.list(context, request)
  }),
  defineRpcOperation({
    method: PARTY_ADDRESS_METHODS.CREATE,
    access: 'session',
    policy: PARTIES_PERMISSIONS.MANAGE,
    validate: isCreatePartyAddressRequest,
    handle: (context, request) => partyAddressesService.create(context, request)
  }),
  defineRpcOperation({
    method: PARTY_ADDRESS_METHODS.UPDATE,
    access: 'session',
    policy: PARTIES_PERMISSIONS.MANAGE,
    validate: isUpdatePartyAddressRequest,
    handle: (context, request) => partyAddressesService.update(context, request)
  }),
  defineRpcOperation({
    method: PARTY_ADDRESS_METHODS.STATUS,
    access: 'session',
    policy: PARTIES_PERMISSIONS.MANAGE,
    validate: isChangePartyAddressStatusRequest,
    handle: (context, request) => partyAddressesService.changeStatus(context, request)
  })
]

export default operations
