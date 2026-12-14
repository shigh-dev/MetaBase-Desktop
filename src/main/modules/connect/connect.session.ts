// src/main/modules/connect/connect.session.ts
import type { AuthenticatedContext } from '../auth/auth.session'
export interface ConnectSession {
  readonly senderId:number
  readonly sessionId:string
  readonly userId:string
  readonly tenantId:string
  readonly deviceId:string
  readonly membershipId:string
  readonly credentialVersion:number
  readonly mfaSatisfied:boolean
}
export function bindConnectSession(senderId:number, actor:AuthenticatedContext):ConnectSession {
  return {senderId,sessionId:actor.sessionId,userId:actor.userId,tenantId:actor.tenantId,deviceId:actor.deviceId,membershipId:actor.membershipId,credentialVersion:actor.credentialVersion,mfaSatisfied:actor.mfaSatisfied}
}
export function matchesConnectSession(binding:ConnectSession,senderId:number,actor:AuthenticatedContext):boolean {
  return binding.senderId===senderId && binding.sessionId===actor.sessionId && binding.userId===actor.userId && binding.tenantId===actor.tenantId && binding.deviceId===actor.deviceId && binding.membershipId===actor.membershipId && binding.credentialVersion===actor.credentialVersion && binding.mfaSatisfied===actor.mfaSatisfied && !actor.mustChangePassword
}
