
 // src/main/modules/workspace/workspace.module.ts

 import {
   WORKSPACE_METHODS,
   isWorkspaceEmptyPayload
 } from '../../../shared/contracts/workspace'

 import {
   defineRpcOperation
 } from '../../platform/ipc/rpc-router'

 import {
   defineBackendModule
 } from '../../platform/modules/registry'

 import { workspaceService } from './workspace.service'

 export default defineBackendModule({
   id: 'workspace',

   operations: [
     defineRpcOperation({
       method: WORKSPACE_METHODS.CONTEXT,
       access: 'session',
       policy: WORKSPACE_METHODS.CONTEXT,
       validate: isWorkspaceEmptyPayload,
       handle: (context) =>
         workspaceService.getContext(context)
     })
   ]
 })
