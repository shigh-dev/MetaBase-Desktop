// src/main/modules/connect/connect.workspace-rpc.ts
import type { WebContents } from 'electron'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { BRANCH_WORKSPACE_METHODS as M, isBranchWorkspacePageRequest } from '../../../shared/contracts/connect/connect.workspace'
import { isBranchBusinessQuery, isBranchBusinessExportRequest } from '../../../shared/contracts/connect/connect.business'
import { isSnapshot } from '../../../shared/contracts/connect/connect.read'
import { branchWindowFor } from './connect.window-session'
import { connectRuntime } from './connect.runtime'
import { connectFault } from './connect.errors'

export async function dispatchBranchWorkspace(sender: WebContents, method: string, payload: unknown): Promise<unknown> {
  const entry = branchWindowFor(sender)
  if (!entry) throw new RpcFault('ACCESS_DENIED')
  // Fail closed before entering any business service. No generic forwarding or local fallback.
  if (method !== M.CONTEXT && method !== M.PAGE && method !== M.BUSINESS && method !== M.SUMMARY && method !== M.EXPORT && method !== M.CLOSE) throw new RpcFault('ACCESS_DENIED')
  if (method === M.PAGE ? !isBranchWorkspacePageRequest(payload) : method === M.BUSINESS ? !isBranchBusinessQuery(payload) : method === M.SUMMARY ? !isSnapshot(payload) : method === M.EXPORT ? !isBranchBusinessExportRequest(payload) : payload !== null) throw new RpcFault('INVALID_PAYLOAD')
  try {
    await entry.authorize()
    if (branchWindowFor(sender) !== entry) throw new RpcFault('ACCESS_DENIED')
    if (method === M.CLOSE) {
      setImmediate(() => { if (!entry.window.isDestroyed()) entry.window.destroy() })
      return { closed: true }
    }
    const { binding, actor, peerId, relationship } = entry
    const authorizeWindow=async()=>{await entry.authorize();if(branchWindowFor(sender)!==entry)throw new RpcFault('ACCESS_DENIED')}
    const result = method === M.SUMMARY && isSnapshot(payload)
      ? await connectRuntime.workspaceSummary(binding.senderId,actor,peerId,relationship,payload)
      : method === M.EXPORT && isBranchBusinessExportRequest(payload)
      ? await connectRuntime.workspaceExport({senderId:sender.id,requestId:'branch-export',method,principal:{kind:'anonymous'}},binding.senderId,actor,peerId,relationship,payload,authorizeWindow)
      : method === M.CONTEXT
      ? await connectRuntime.workspaceInfo(binding.senderId, actor, peerId, relationship)
      : method === M.BUSINESS && isBranchBusinessQuery(payload)
        ? await connectRuntime.workspaceBusiness(binding.senderId, actor, peerId, relationship, payload)
        : isBranchWorkspacePageRequest(payload)
        ? await connectRuntime.workspacePage(binding.senderId, actor, peerId, relationship, payload)
        : null
    await entry.authorize()
    if (branchWindowFor(sender) !== entry) throw new RpcFault('ACCESS_DENIED')
    return result
  } catch (error) { throw connectFault(error) }
}
