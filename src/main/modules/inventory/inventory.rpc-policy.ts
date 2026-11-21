/** The TENANT-scoped transport gate is NOT a substitute for BRANCH authorization. */
export const INVENTORY_RPC_GATE_PERMISSION = 'inventory.rpc.access' as const
export const INVENTORY_RPC_GATE_DEFINITION = {
  code: INVENTORY_RPC_GATE_PERMISSION,
  module: 'inventory', resource: 'rpc', action: 'access',
  riskLevel: 'LOW', allowedScope: 'TENANT', canUseOffline: true
} as const
