import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import {
  PARTY_RELATIONSHIP_METHODS,
  isPartyRelationshipListRequest,
  isCreatePartyRelationshipRequest,
  isUpdatePartyRelationshipRequest,
  isChangePartyRelationshipStatusRequest
} from '../../../shared/contracts/party-relationships'
import { PARTIES_PERMISSIONS } from './parties.permissions'
import { partyRelationshipsService } from './parties.relationships.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: PARTY_RELATIONSHIP_METHODS.LIST, access: 'session',
    policy: PARTIES_PERMISSIONS.VIEW, validate: isPartyRelationshipListRequest,
    handle: (context, request) => partyRelationshipsService.list(context, request)
  }),
  defineRpcOperation({
    method: PARTY_RELATIONSHIP_METHODS.CREATE, access: 'session',
    policy: PARTIES_PERMISSIONS.MANAGE, validate: isCreatePartyRelationshipRequest,
    handle: (context, request) => partyRelationshipsService.create(context, request)
  }),
  defineRpcOperation({
    method: PARTY_RELATIONSHIP_METHODS.UPDATE, access: 'session',
    policy: PARTIES_PERMISSIONS.MANAGE, validate: isUpdatePartyRelationshipRequest,
    handle: (context, request) => partyRelationshipsService.update(context, request)
  }),
  defineRpcOperation({
    method: PARTY_RELATIONSHIP_METHODS.STATUS, access: 'session',
    policy: PARTIES_PERMISSIONS.MANAGE, validate: isChangePartyRelationshipStatusRequest,
    handle: (context, request) => partyRelationshipsService.changeStatus(context, request)
  })
]
export default operations
