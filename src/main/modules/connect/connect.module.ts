// src/main/modules/connect/connect.module.ts

import { defineBackendModule } from '../../platform/modules/registry'
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import {
  CONNECT_METHODS as M,
  CONNECT_POLICY as policy,
  isConnectEmpty,
  isConnectStart,
  isConnectPair,
  isConnectApproval,
  isConnectDecision,
  isConnectPeerPassword,
  isConnectPeerRequest,
  isConnectShare,
  isConnectCacheQuery
} from '../../../shared/contracts/connect/connect.control'
import { isConnectExportRequest } from '../../../shared/contracts/connect/connect.export'
import { connectActor, connectStatusActor } from './connect.access'
import { connectRuntime as runtime } from './connect.runtime'
import { connectFailure } from './connect.audit'
import { connectFault } from './connect.errors'
import { openBranchWorkspace } from './connect.window'

async function controlled<T>(
  stage: string,
  fn: () => Promise<T>
): Promise<T> {
  try {
    return await fn()
  } catch (error) {
    connectFailure(stage, error)
    throw connectFault(error)
  }
}

export default defineBackendModule({
  id: 'connect',
  operations: [
    defineRpcOperation({
      method: M.STATUS,
      access: 'session',
      policy,
      validate: isConnectEmpty,
      handle: ctx =>
        controlled(M.STATUS, async () =>
          runtime.status(ctx.senderId, await connectStatusActor(ctx))
        )
    }),

    defineRpcOperation({
      method: M.START,
      access: 'session',
      policy,
      validate: isConnectStart,
      handle: ctx =>
        controlled(M.START, async () =>
          runtime.start(ctx.senderId, await connectActor(ctx))
        )
    }),

    defineRpcOperation({
      method: M.STOP,
      access: 'session',
      policy,
      validate: isConnectEmpty,
      handle: ctx =>
        controlled(M.STOP, async () => {
          await runtime.stopOwner(
            ctx.senderId,
            await connectActor(ctx)
          )
          return { stopped: true }
        })
    }),

    defineRpcOperation({
      method: M.INVITE,
      access: 'session',
      policy,
      validate: isConnectEmpty,
      handle: ctx =>
        controlled(M.INVITE, async () =>
          runtime.invite(ctx.senderId, await connectActor(ctx))
        )
    }),

    defineRpcOperation({
      method: M.PAIR,
      access: 'session',
      policy,
      validate: isConnectPair,
      handle: (ctx, q) =>
        controlled(M.PAIR, async () =>
          runtime.pair(
            ctx.senderId,
            await connectActor(ctx),
            q.deviceId
          )
        )
    }),

    defineRpcOperation({
      method: M.APPROVE,
      access: 'session',
      policy,
      validate: isConnectApproval,
      handle: (ctx, q) =>
        controlled(M.APPROVE, async () =>
          runtime.approve(
            ctx.senderId,
            await connectActor(ctx),
            q.peerId,
            q.requestId
          )
        )
    }),

    defineRpcOperation({
      method: M.CONFIRM,
      access: 'session',
      policy,
      validate: isConnectPeerRequest,
      handle: (ctx, q) =>
        controlled(M.CONFIRM, async () =>
          runtime.confirm(
            ctx.senderId,
            await connectActor(ctx),
            q.peerId
          )
        )
    }),

    defineRpcOperation({
      method: M.CANCEL_PAIR,
      access: 'session',
      policy,
      validate: isConnectDecision,
      handle: (ctx, q) =>
        controlled(M.CANCEL_PAIR, async () =>
          runtime.cancelPair(
            ctx.senderId,
            await connectActor(ctx),
            q.peerId,
            q.requestId
          )
        )
    }),

    defineRpcOperation({
      method: M.REVOKE,
      access: 'session',
      policy,
      validate: isConnectPeerPassword,
      handle: (ctx, q) =>
        controlled(M.REVOKE, async () =>
          runtime.revoke(
            ctx.senderId,
            await connectActor(ctx, q.password),
            q.peerId,
            q.pairedAt,
            q.requestId
          )
        )
    }),

    defineRpcOperation({
      method: M.PROBE,
      access: 'session',
      policy,
      validate: isConnectPeerRequest,
      handle: (ctx, q) =>
        controlled(M.PROBE, async () =>
          runtime.probe(
            ctx.senderId,
            await connectActor(ctx),
            q.peerId
          )
        )
    }),

    defineRpcOperation({
      method: M.SHARE,
      access: 'session',
      policy,
      validate: isConnectShare,
      handle: (ctx, q) =>
        controlled(M.SHARE, async () =>
          runtime.share(
            ctx.senderId,
            await connectActor(ctx, q.password),
            q.peerId,
            q.requestId,
            q.consentPolicy
          )
        )
    }),

    defineRpcOperation({
      method: M.SHARES,
      access: 'session',
      policy,
      validate: isConnectPeerRequest,
      handle: (ctx, q) =>
        controlled(M.SHARES, async () =>
          runtime.shares(
            ctx.senderId,
            await connectActor(ctx),
            q.peerId
          )
        )
    }),

    defineRpcOperation({
      method: M.SYNC_BEGIN,
      access: 'session',
      policy,
      validate: isConnectPeerRequest,
      handle: (ctx, q) =>
        controlled(M.SYNC_BEGIN, async () =>
          runtime.syncBegin(
            ctx.senderId,
            await connectActor(ctx),
            q.peerId
          )
        )
    }),

    defineRpcOperation({
      method: M.SYNC_STEP,
      access: 'session',
      policy,
      validate: isConnectPeerRequest,
      handle: (ctx, q) =>
        controlled(M.SYNC_STEP, async () =>
          runtime.syncStep(
            ctx.senderId,
            await connectActor(ctx),
            q.peerId
          )
        )
    }),

    defineRpcOperation({
      method: M.SYNC_CANCEL,
      access: 'session',
      policy,
      validate: isConnectEmpty,
      handle: ctx =>
        controlled(M.SYNC_CANCEL, async () =>
          runtime.syncCancel(
            ctx.senderId,
            await connectActor(ctx)
          )
        )
    }),

    defineRpcOperation({
      method: M.OPEN_WORKSPACE,
      access: 'session',
      policy,
      validate: isConnectPeerRequest,
      handle: (ctx, q) =>
        controlled(M.OPEN_WORKSPACE, async () =>
          openBranchWorkspace(
            ctx,
            await connectActor(ctx),
            q.peerId
          )
        )
    }),

    defineRpcOperation({
      method: M.CACHE_INFO,
      access: 'session',
      policy,
      validate: isConnectPeerRequest,
      handle: (ctx, q) =>
        controlled(M.CACHE_INFO, async () =>
          runtime.cacheInfo(
            ctx.senderId,
            await connectActor(ctx),
            q.peerId
          )
        )
    }),

    defineRpcOperation({
      method: M.CACHE_PAGE,
      access: 'session',
      policy,
      validate: isConnectCacheQuery,
      handle: (ctx, q) =>
        controlled(M.CACHE_PAGE, async () =>
          runtime.cachePage(
            ctx.senderId,
            await connectActor(ctx),
            q.peerId,
            q.dataset,
            q.index
          )
        )
    }),

    defineRpcOperation({
      method: M.EXPORT,
      access: 'session',
      policy,
      validate: isConnectExportRequest,
      handle: (ctx, q) =>
        controlled(M.EXPORT, async () =>
          runtime.exportPage(
            ctx,
            await connectActor(ctx),
            q
          )
        )
    })
  ]
})