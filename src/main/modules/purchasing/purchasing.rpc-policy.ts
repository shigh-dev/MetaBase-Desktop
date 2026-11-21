// Repo: src/main/modules/purchasing/purchasing.rpc-policy.ts
export const PURCHASING_RPC_GATE_PERMISSION = 'purchasing.rpc.access' as const
export const PURCHASING_RPC_GATE_DEFINITION = {
  code: PURCHASING_RPC_GATE_PERMISSION,
  module: 'purchasing', resource: 'rpc', action: 'access',
  riskLevel: 'LOW', allowedScope: 'TENANT', canUseOffline: true
} as const
