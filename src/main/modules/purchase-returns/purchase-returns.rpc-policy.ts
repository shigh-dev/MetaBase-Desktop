// src\main\modules\purchase-returns\purchase-returns.rpc-policy.ts
export const PURCHASE_RETURNS_RPC_GATE_PERMISSION = 'purchase-returns.rpc.access' as const

export const PURCHASE_RETURNS_RPC_GATE_DEFINITION = {
  code: PURCHASE_RETURNS_RPC_GATE_PERMISSION,
  module: 'purchase-returns', resource: 'rpc', action: 'access',
  riskLevel: 'LOW', allowedScope: 'TENANT', canUseOffline: true
} as const
