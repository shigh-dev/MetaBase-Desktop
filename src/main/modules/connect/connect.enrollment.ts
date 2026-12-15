// src/main/modules/connect/connect.enrollment.ts
import { isEnrollmentReply,type EnrollmentRequest,type EnrollmentReply,HUB_ENROLLMENT_TIMEOUT_MS } from '../../../shared/contracts/connect/connect.enrollment'
export async function requestHubEnrollment(call:(request:EnrollmentRequest,signal:AbortSignal)=>Promise<unknown>,signal:AbortSignal):Promise<EnrollmentReply>{
 const bounded=AbortSignal.any([signal,AbortSignal.timeout(HUB_ENROLLMENT_TIMEOUT_MS)])
 const reply=await call({version:1,kind:'enroll'},bounded);bounded.throwIfAborted()
 if(!isEnrollmentReply(reply))throw new Error('CONNECT_DISCOVERY_FAILED')
 return reply
}
