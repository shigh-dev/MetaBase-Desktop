// src/main/modules/parties/parties.core.rpc.ts

import {
  defineRpcOperation
} from '../../platform/ipc/rpc-router'

import type {
  RpcOperation
} from '../../platform/ipc/rpc-router'

import {
  PARTIES_METHODS,
  isPartyListRequest,
  isPartyIdRequest,
  isPartyCodePreviewRequest,
  isCreatePartyRequest,
  isUpdatePartyRequest,
  isPartyStatusRequest
} from '../../../shared/contracts/parties'

import {
  PARTIES_PERMISSIONS
} from './parties.permissions'

import {
  partiesService
} from './parties.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: PARTIES_METHODS.LIST,
    access: 'session',
    policy: PARTIES_PERMISSIONS.VIEW,
    validate: isPartyListRequest,

    handle: (context, request) =>
      partiesService.list(context, request)
  }),

  defineRpcOperation({
    method: PARTIES_METHODS.GET,
    access: 'session',
    policy: PARTIES_PERMISSIONS.VIEW,
    validate: isPartyIdRequest,

    handle: (context, request) =>
      partiesService.get(context, request)
  }),

  defineRpcOperation({
    method: PARTIES_METHODS.NEXT_CODE,
    access: 'session',
    policy: PARTIES_PERMISSIONS.MANAGE,
    validate: isPartyCodePreviewRequest,

    handle: (context) =>
      partiesService.nextCode(context)
  }),

  defineRpcOperation({
    method: PARTIES_METHODS.CREATE,
    access: 'session',
    policy: PARTIES_PERMISSIONS.MANAGE,
    validate: isCreatePartyRequest,

    handle: (context, request) =>
      partiesService.create(context, request)
  }),

  defineRpcOperation({
    method: PARTIES_METHODS.UPDATE,
    access: 'session',
    policy: PARTIES_PERMISSIONS.MANAGE,
    validate: isUpdatePartyRequest,

    handle: (context, request) =>
      partiesService.update(context, request)
  }),

  defineRpcOperation({
    method: PARTIES_METHODS.STATUS,
    access: 'session',
    policy: PARTIES_PERMISSIONS.STATUS_MANAGE,
    validate: isPartyStatusRequest,

    handle: (context, request) =>
      partiesService.changeStatus(context, request)
  })
]

export default operations