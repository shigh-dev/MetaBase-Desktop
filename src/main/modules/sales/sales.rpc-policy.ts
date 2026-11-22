// src\main\modules\sales\sales.rpc-policy.ts
export const SALES_RPC_GATE_PERMISSION = 'sales.rpc.access' as const

export const SALES_RPC_GATE_DEFINITION = {
  code: SALES_RPC_GATE_PERMISSION,
  module: 'sales', resource: 'rpc', action: 'access',
  riskLevel: 'LOW', allowedScope: 'TENANT', canUseOffline: true
} as const
