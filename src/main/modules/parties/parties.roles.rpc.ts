import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import {
  PARTY_ROLE_METHODS,
  isPartyRoleListRequest,
  isCreatePartyRoleRequest,
  isUpdatePartyRoleRequest,
  isChangePartyRoleStatusRequest
} from '../../../shared/contracts/party-roles'
import { PARTIES_PERMISSIONS } from './parties.permissions'
import { partyRolesService } from './parties.roles.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: PARTY_ROLE_METHODS.LIST,
    access: 'session',
    policy: PARTIES_PERMISSIONS.VIEW,
    validate: isPartyRoleListRequest,
    handle: (context, request) => partyRolesService.list(context, request)
  }),
  defineRpcOperation({
    method: PARTY_ROLE_METHODS.CREATE,
    access: 'session',
    policy: PARTIES_PERMISSIONS.MANAGE,
    validate: isCreatePartyRoleRequest,
    handle: (context, request) => partyRolesService.create(context, request)
  }),
  defineRpcOperation({
    method: PARTY_ROLE_METHODS.UPDATE,
    access: 'session',
    policy: PARTIES_PERMISSIONS.MANAGE,
    validate: isUpdatePartyRoleRequest,
    handle: (context, request) => partyRolesService.update(context, request)
  }),
  defineRpcOperation({
    method: PARTY_ROLE_METHODS.STATUS,
    access: 'session',
    policy: PARTIES_PERMISSIONS.MANAGE,
    validate: isChangePartyRoleStatusRequest,
    handle: (context, request) => partyRolesService.changeStatus(context, request)
  })
]

export default operations
