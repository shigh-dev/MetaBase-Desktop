// src/shared/contracts/connect/connect.enrollment.ts
import { connectRecord,exactKeys } from './connect.protocol'
export const HUB_ENROLLMENT_PROTOCOL='/metabase/connect/enrollment/1.0.0'
export const HUB_ENROLLMENT_TIMEOUT_MS=4500
export const HUB_MAX_ENROLLED=2048
export const HUB_MAX_PENDING=256
export const HUB_PENDING_TTL_MS=24*60*60_000
export type EnrollmentRequest={version:1;kind:'enroll'}
export type EnrollmentReply={version:1;state:'approved'|'pending'|'denied'|'busy'}
export function isEnrollmentRequest(v:unknown):v is EnrollmentRequest{return connectRecord(v)&&exactKeys(v,['version','kind'])&&v.version===1&&v.kind==='enroll'}
export function isEnrollmentReply(v:unknown):v is EnrollmentReply{return connectRecord(v)&&exactKeys(v,['version','state'])&&v.version===1&&typeof v.state==='string'&&['approved','pending','denied','busy'].includes(v.state)}
