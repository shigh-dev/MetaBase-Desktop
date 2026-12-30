// Shared local system permission policy; no runtime manifest imports.
import type { Permission, Prisma } from '../../../../generated/prisma/client'
import type { FeaturePermissionDefinition } from './feature-permissions.registry'
import { RpcFault } from '../ipc/rpc-router'

// One-time policy upgrade for the exact formerly online-only local permissions.
// Do not normalize unrelated permissions or disable any authentication/approval checks.
const OFFLINE_POLICY_UPGRADE = new Set<string>([
  'accounting.rpc.access',
  'accounting.accounts.view', 'accounting.accounts.manage',
  'accounting.periods.view', 'accounting.periods.manage',
  'accounting.journals.view', 'accounting.journals.manage',
  'accounting.posting.manage', 'accounting.integrity.view',
  'payments.rpc.access',
  'payments.methods.view', 'payments.methods.manage',
  'payments.bank.view', 'payments.bank.manage',
  'payments.receipts.view', 'payments.receipts.manage',
  'payments.disbursements.view', 'payments.disbursements.manage',
  'payments.lifecycle.manage', 'payments.allocations.manage',
  'payments.cash.view', 'payments.refunds.manage',
  'payments.reconciliation.view', 'payments.integrity.view',
  'reporting.rpc.access',
  'reporting.sales.view', 'reporting.purchases.view', 'reporting.inventory.view',
  'reporting.payments.view', 'reporting.accounting.view',
  'reporting.integrity.view', 'reporting.saved.manage',
  'purchasing.orders.approve', 'purchasing.receipts.post',
  'purchasing.invoices.post', 'purchasing.integrity.view',
  'purchase-returns.integrity.view'
])

// Only these two return operations independently verify the actual online approval
// chain in their transaction. They remain online-only; no role grants change.
const WORKFLOW_APPROVAL_POLICY_UPGRADE = new Set<string>([
  'purchase-returns.returns.approve',
  'purchase-returns.returns.post'
])

export function expectedPolicy(def: FeaturePermissionDefinition) {
  return {
    module: def.module,
    resource: def.resource,
    action: def.action,
    riskLevel: def.riskLevel,
    allowedScope: def.allowedScope ?? 'TENANT',
    isSystemManaged: true,
    canUseOffline: def.canUseOffline ?? true,
    requiresFreshAuthentication: def.requiresFreshAuthentication ?? false,
    requiresOnlineApproval: def.requiresOnlineApproval ?? false
  } as const
}

export type StoredPermissionPolicy = {
  readonly [K in keyof ReturnType<typeof expectedPolicy>]: unknown
}

export function policyDifferences(
  stored: StoredPermissionPolicy,
  expected: ReturnType<typeof expectedPolicy>
): (keyof StoredPermissionPolicy)[] {
  return (Object.keys(expected) as (keyof StoredPermissionPolicy)[])
    .filter(key => stored[key] !== expected[key])
}

/**
 * Shared by the legacy owner bootstrap and scoped feature provisioning.
 * Upgrade only exact, reviewed legacy policy differences on active system permissions.
 * No role grants change; online return approval is still verified by its workflow.
 */
export async function upgradeReviewedOfflinePermission(
  tx: Prisma.TransactionClient,
  permission: Permission,
  manifestId: string,
  code: string,
  expected: ReturnType<typeof expectedPolicy>
): Promise<Permission> {
  if (permission.code !== code) return permission
  const differences = policyDifferences(permission, expected)
  if (
    WORKFLOW_APPROVAL_POLICY_UPGRADE.has(code) &&
    differences.length === 1 && differences[0] === 'requiresOnlineApproval' &&
    manifestId === 'purchase-returns' && expected.module === manifestId &&
    expected.resource === 'returns' &&
    expected.action === (code.endsWith('.approve') ? 'approve' : 'post') &&
    expected.riskLevel === 'CRITICAL' && expected.allowedScope === 'BRANCH' &&
    expected.canUseOffline === false && expected.requiresFreshAuthentication === false &&
    permission.requiresOnlineApproval === true && expected.requiresOnlineApproval === false &&
    permission.status === 'ACTIVE' && permission.deprecatedAt === null && permission.disabledAt === null
  ) {
    const changed = await tx.permission.updateMany({
      where: { id: permission.id, code, version: permission.version, ...expected,
        requiresOnlineApproval: true, status: 'ACTIVE', deprecatedAt: null, disabledAt: null },
      data: { requiresOnlineApproval: false, version: { increment: 1 } }
    })
    if (changed.count !== 1) throw new RpcFault('CONFLICT')
    return { ...permission, requiresOnlineApproval: false, version: permission.version + 1 }
  }
  if (!OFFLINE_POLICY_UPGRADE.has(code)) return permission
  if (
    differences.length !== 1 ||
    differences[0] !== 'canUseOffline' ||
    manifestId !== expected.module ||
    permission.canUseOffline !== false ||
    expected.canUseOffline !== true ||
    expected.requiresOnlineApproval ||
    expected.requiresFreshAuthentication ||
    permission.status !== 'ACTIVE' ||
    permission.deprecatedAt !== null ||
    permission.disabledAt !== null
  ) return permission

  const changed = await tx.permission.updateMany({
    where: {
      id: permission.id,
      code: permission.code,
      version: permission.version,
      ...expected,
      canUseOffline: false,
      status: 'ACTIVE',
      deprecatedAt: null,
      disabledAt: null
    },
    data: { canUseOffline: true, version: { increment: 1 } }
  })
  if (changed.count !== 1) throw new RpcFault('CONFLICT')
  return { ...permission, canUseOffline: true, version: permission.version + 1 }
}

