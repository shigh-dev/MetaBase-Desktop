export const WAREHOUSE_RPC_GATE_PERMISSION = 'warehouses.rpc.access' as const

export const WAREHOUSE_RPC_GATE_DEFINITION = {
  code: WAREHOUSE_RPC_GATE_PERMISSION,
  module: 'warehouses',
  resource: 'rpc',
  action: 'access',
  riskLevel: 'LOW',
  allowedScope: 'TENANT',
  canUseOffline: true
} as const
