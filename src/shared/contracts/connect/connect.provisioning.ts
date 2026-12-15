// src/shared/contracts/connect/connect.provisioning.ts
export type ConnectProvisioningState='unconfigured'|'connecting'|'pending'|'approved'|'denied'|'unavailable'
export interface ConnectProvisioningView {readonly state:ConnectProvisioningState}
