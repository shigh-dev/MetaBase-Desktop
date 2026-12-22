import { FACTORY_RESET_METHODS as M, FACTORY_RESET_POLICY as POLICY,
  isFactoryResetBegin, isFactoryResetCommit, isFactoryResetCancel } from '../../../shared/contracts/factory-reset'
import type { FactoryResetResult } from '../../../shared/contracts/factory-reset'
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import { defineBackendModule } from '../../platform/modules/registry'
import { AuthFault } from '../auth/auth.security'
import { RecoveryFault } from '../password-recovery/password-recovery.service'
import { LicenseFault } from '../license/license.service'
import { FactoryResetFault } from './factory-reset.security'
import { factoryResetService as service } from './factory-reset.service'

async function execute<T>(work: () => Promise<T>): Promise<FactoryResetResult<T>> {
  try { return {ok:true,data:await work()} }
  catch (error) {
    if (error instanceof FactoryResetFault || error instanceof RecoveryFault) return {ok:false,error:error.code}
    if (error instanceof AuthFault) return {ok:false,error:
      error.code === 'RATE_LIMITED' || error.code === 'ACCOUNT_LOCKED' ? 'RATE_LIMITED' :
        error.code === 'INVALID_CREDENTIALS' ? 'INVALID_PASSWORD' :
        error.code === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'ACCESS_DENIED'}
    if (error instanceof LicenseFault) return {ok:false,error:'ACCESS_DENIED'}
    console.error('[MetaBase] Factory reset unavailable',{name:error instanceof Error?error.name:'Unknown'})
    return {ok:false,error:'UNAVAILABLE'}
  }
}

export default defineBackendModule({
  id:'factory-reset', operations:[
    defineRpcOperation({method:M.BEGIN,access:'session',policy:POLICY,validate:isFactoryResetBegin,
      handle:(context,input)=>execute(()=>service.begin(context.senderId,input.password))}),
    defineRpcOperation({method:M.COMMIT,access:'session',policy:POLICY,validate:isFactoryResetCommit,
      handle:(context,input)=>execute(()=>service.commit(context.senderId,input))}),
    defineRpcOperation({method:M.CANCEL,access:'session',policy:POLICY,validate:isFactoryResetCancel,
      handle:(context,input)=>execute(async()=>service.cancel(context.senderId,input.token))})
  ]
})
