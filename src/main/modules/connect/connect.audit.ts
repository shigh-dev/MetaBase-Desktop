// src/main/modules/connect/connect.audit.ts
// Operational security events, not the financial audit chain. Never log invitations, keys, passwords or addresses.
export type ConnectAuditAction='started'|'stopped'|'approved'|'confirmed'|'revoked'|'failed'|'requested'|'rejected'|'cancelled'|'revocation-delivered'|'revocation-pending'
export function connectAudit(action:ConnectAuditAction):void { console.info('[MetaBase Connect]',action) }
