// src/main/platform/ipc/rpc-router.ts
import {enterWork,leaveWork} from '../lifecycle/maintenance.gate'

import type { IpcMainInvokeEvent } from 'electron'
import { isRecoveryPending } from '../../modules/backup/recovery/recovery.gate'

import {
  RPC_CHANNEL,
  RPC_PROTOCOL_VERSION,
  isRpcErrorCode,
  isRpcResponse,
  isRpcMethod,
  isRpcRequest,
  isRpcRequestId
} from '../../../shared/contracts/rpc'

import type { RpcAccess, RpcErrorCode, RpcResponse } from '../../../shared/contracts/rpc'

import { assertTrustedIpcSender, isBranchIpcSender, registerProtectedIpcHandler } from '../../security/ipc-guard'
import { BUSINESS_EVENT_CHANNEL } from '../../../shared/contracts/business-events/business-events'
import { discoverBusinessEventRegistry } from '../events/business-event-registry'
import type { BusinessEventRegistry } from '../events/business-event-registry'
import { BusinessEventDispatcher } from '../events/business-event-dispatcher'

export type RpcPrincipal =
  | {
      readonly kind: 'anonymous'
    }
  | {
      readonly kind: 'setup'
      readonly setupGrantId: string
    }
  | {
      readonly kind: 'session'
      readonly userId: string
      readonly tenantId: string
      readonly deviceId: string
      readonly sessionId: string
    }

export interface RpcContext {
  readonly requestId: string
  readonly method: string
  readonly senderId: number
  readonly principal: RpcPrincipal
}

export interface RpcOperation {
  readonly method: string
  readonly access: RpcAccess
  readonly policy?: string
  readonly validate: (value: unknown) => boolean
  readonly handle: (context: RpcContext, payload: unknown) => unknown | Promise<unknown>
}

export interface RpcAuthorizers {
  readonly verifySetup?: (
    event: IpcMainInvokeEvent,
    method: string
  ) => Promise<Extract<RpcPrincipal, { kind: 'setup' }> | null>

  readonly verifySession?: (
    event: IpcMainInvokeEvent,
    method: string,
    policy: string
  ) => Promise<Extract<RpcPrincipal, { kind: 'session' }> | null>
}

interface RequestBucket {
  startedAt: number
  count: number
  active: number
}

const WINDOW_MS = 10_000
const MAX_REQUESTS_PER_WINDOW = 120
const MAX_CONCURRENT_REQUESTS = 16

export class RpcFault extends Error {
  constructor(public readonly code: RpcErrorCode) {
    super(code)
    this.name = 'RpcFault'
  }
}

export function defineRpcOperation<Input>(definition: {
  readonly method: string
  readonly access: RpcAccess
  readonly policy?: string
  readonly validate: (value: unknown) => value is Input
  readonly handle: (context: RpcContext, payload: Input) => unknown | Promise<unknown>
}): RpcOperation {
  return {
    method: definition.method,
    access: definition.access,
    policy: definition.policy,
    validate: definition.validate,
    handle: (context, payload) => {
      return definition.handle(context, payload as Input)
    }
  }
}

function failure(requestId: string, code: RpcErrorCode): RpcResponse {
  return {
    version: RPC_PROTOCOL_VERSION,
    requestId,
    ok: false,
    error: { code }
  }
}

export class RpcRouter {
  private readonly operations = new Map<string, RpcOperation>()

  private readonly buckets = new Map<number, RequestBucket>()

  private installed = false
  private businessEvents: BusinessEventRegistry | undefined
  private readonly businessEventDispatcher = new BusinessEventDispatcher()

  constructor(private readonly authorizers: RpcAuthorizers = {}) {}

  register(operation: RpcOperation): void {
    if (this.installed) {
      throw new Error('RPC_ROUTER_ALREADY_INSTALLED')
    }

    if (!isRpcMethod(operation.method)) {
      throw new Error('INVALID_RPC_METHOD')
    }

    if (
      operation.access !== 'public' &&
      operation.access !== 'setup' &&
      operation.access !== 'session'
    ) {
      throw new Error('INVALID_RPC_ACCESS')
    }

    if (typeof operation.validate !== 'function' || typeof operation.handle !== 'function') {
      throw new Error('INVALID_RPC_OPERATION')
    }

    if (
      operation.access === 'session' &&
      (typeof operation.policy !== 'string' || operation.policy.trim().length === 0)
    ) {
      throw new Error('RPC_POLICY_REQUIRED')
    }

    if (operation.access !== 'session' && operation.policy !== undefined) {
      throw new Error('RPC_UNEXPECTED_POLICY')
    }

    if (this.operations.has(operation.method)) {
      throw new Error(`DUPLICATE_RPC_METHOD:${operation.method}`)
    }

    this.operations.set(operation.method, operation)
  }

  install(): void {
    if (this.installed) {
      throw new Error('RPC_ROUTER_ALREADY_INSTALLED')
    }

    this.businessEvents = discoverBusinessEventRegistry(
      (method) => this.operations.get(method)?.access === 'session'
    )

    registerProtectedIpcHandler(RPC_CHANNEL, (event, ...args: unknown[]) =>
      this.dispatch(event, args)
    )

    this.installed = true
  }

  private acquire(senderId: number): RpcErrorCode | null {
    const now = Date.now()

    if (this.buckets.size > 128) {
      for (const [id, bucket] of this.buckets) {
        if (bucket.active === 0 && now - bucket.startedAt >= WINDOW_MS) {
          this.buckets.delete(id)
        }
      }
    }

    let bucket = this.buckets.get(senderId)

    if (!bucket) {
      bucket = {
        startedAt: now,
        count: 0,
        active: 0
      }

      this.buckets.set(senderId, bucket)
    }

    if (now - bucket.startedAt >= WINDOW_MS) {
      bucket.startedAt = now
      bucket.count = 0
    }

    if (bucket.count >= MAX_REQUESTS_PER_WINDOW) {
      return 'RATE_LIMITED'
    }

    bucket.count += 1

    if (bucket.active >= MAX_CONCURRENT_REQUESTS) {
      return 'BUSY'
    }

    bucket.active += 1

    return null
  }

  private release(senderId: number): void {
    const bucket = this.buckets.get(senderId)

    if (bucket) {
      bucket.active = Math.max(0, bucket.active - 1)
    }
  }

  private async authorize(
    event: IpcMainInvokeEvent,
    operation: RpcOperation
  ): Promise<RpcPrincipal> {
    if (operation.access === 'public') {
      return { kind: 'anonymous' }
    }

    if (operation.access === 'setup') {
      const principal = await this.authorizers.verifySetup?.(event, operation.method)

      if (
        !principal ||
        principal.kind !== 'setup' ||
        typeof principal.setupGrantId !== 'string' ||
        principal.setupGrantId.length === 0
      ) {
        throw new RpcFault('SETUP_REQUIRED')
      }

      return principal
    }

    if (!operation.policy) {
      throw new RpcFault('ACCESS_DENIED')
    }

    const principal = await this.authorizers.verifySession?.(
      event,
      operation.method,
      operation.policy
    )

    if (
      !principal ||
      principal.kind !== 'session' ||
      !principal.userId ||
      !principal.tenantId ||
      !principal.deviceId ||
      !principal.sessionId
    ) {
      throw new RpcFault('AUTH_REQUIRED')
    }

    return principal
  }

  private async dispatch(event: IpcMainInvokeEvent, args: unknown[]): Promise<RpcResponse> {
    const raw: unknown = args[0]

    const requestId =
      typeof raw === 'object' && raw !== null && 'requestId' in raw && isRpcRequestId(raw.requestId)
        ? raw.requestId
        : 'invalid_request'

    const senderId = event.sender.id
    if(!enterWork())return failure(requestId,"BUSY")
    const limitError = this.acquire(senderId)

    if (limitError) {
      leaveWork()
      return failure(requestId, limitError)
    }

    try {
      if (args.length !== 1 || !isRpcRequest(raw)) {
        return failure(requestId, 'INVALID_REQUEST')
      }

      if (isRecoveryPending()) return failure(requestId, 'BUSY')
      assertTrustedIpcSender(event, RPC_CHANNEL)

      // Never dispatch branch requests to the local database operation registry.
      if (isBranchIpcSender(event.sender)) {
        const { dispatchBranchWorkspace } = await import('../../modules/connect/connect.workspace-rpc')
        const data = await dispatchBranchWorkspace(event.sender, raw.method, raw.payload)
        const response: RpcResponse = { version: RPC_PROTOCOL_VERSION, requestId: raw.requestId, ok: true, data }
        if (!isRpcResponse(response)) throw new RpcFault('INTERNAL_ERROR')
        return response
      }

      const operation = this.operations.get(raw.method)

      if (!operation) {
        return failure(requestId, 'METHOD_NOT_FOUND')
      }

      let validPayload = false

      try {
        validPayload = operation.validate(raw.payload)
      } catch {
        validPayload = false
      }

      if (!validPayload) {
        return failure(requestId, 'INVALID_PAYLOAD')
      }

      const principal = await this.authorize(event, operation)
      if (isRecoveryPending()) return failure(requestId, 'BUSY')

      const context: RpcContext = Object.freeze({
        requestId: raw.requestId,
        method: raw.method,
        senderId,
        principal: Object.freeze(principal)
      })

      const originatingFrame = event.senderFrame
      const result = await operation.handle(context, raw.payload)

      if (principal.kind === 'session') {
        try {
          const topics = this.businessEvents?.topicsAfterCommit(operation.method, result, raw.payload) ?? []
          const frame = originatingFrame
          if (topics.length > 0 && frame) {
            this.businessEventDispatcher.enqueue(frame, topics, (notification) => {
              assertTrustedIpcSender(event)
              if (frame.isDestroyed() || event.sender.mainFrame !== frame) return
              frame.send(BUSINESS_EVENT_CHANNEL, notification)
            })
          }
        } catch {
          console.error('[MetaBase] Business event scheduling unavailable')
        }
      }

      const data = result === undefined ? null : result

      const response: RpcResponse = {
        version: RPC_PROTOCOL_VERSION,
        requestId: raw.requestId,
        ok: true,
        data
      }

      if (!isRpcResponse(response)) {
        console.error('[MetaBase] RPC response rejected:', {
          requestId,
          method: operation.method
        })

        throw new RpcFault('INTERNAL_ERROR')
      }

      return response
    } catch (error: unknown) {
      if (error instanceof RpcFault && isRpcErrorCode(error.code)) {
        return failure(requestId, error.code)
      }

      console.error('[MetaBase] RPC operation failed:', {
        requestId,
        method: isRpcRequest(raw) ? raw.method : undefined,

        errorName: error instanceof Error ? error.name : 'Unknown',

errorReason:
  error instanceof Error &&
  /^[A-Z][A-Z0-9_]*(?::[a-z0-9.-]+)?$/.test(error.message)
    ? error.message
    : 'UNCLASSIFIED_ERROR',

prismaCode:
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          typeof error.code === 'string' &&
          /^P[0-9]{4}$/.test(error.code)
            ? error.code
            : undefined
      })

      return failure(requestId, 'INTERNAL_ERROR')
    } finally {
      leaveWork()
      this.release(senderId)
    }
  }
}
