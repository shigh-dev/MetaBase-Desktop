// src\main\modules\sales\sales.orders.eligibility.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { SalesActor } from './sales.permission-definitions'

type Tx = Prisma.TransactionClient

export async function verifySalesScope(
  tx: Tx, actor: SalesActor, legalEntityId: string, branchId: string
): Promise<void> {
  const [tenant, entity, branch] = await Promise.all([
    tx.tenant.findFirst({ where: { id: actor.tenantId, status: 'ACTIVE', archivedAt: null },
      select: { id: true } }),
    tx.legalEntity.findFirst({ where: { tenantId: actor.tenantId, id: legalEntityId,
      status: 'ACTIVE', archivedAt: null }, select: { id: true } }),
    tx.branch.findFirst({ where: { tenantId: actor.tenantId, legalEntityId,
      id: branchId, status: 'ACTIVE', archivedAt: null }, select: { id: true } })
  ])
  if (!tenant || !entity || !branch) throw new RpcFault('INVALID_REQUEST')
}

export async function verifySalesCustomer(
  tx: Tx, actor: SalesActor, customerPartyId: string, sensitiveRead: boolean
): Promise<{ code: string; displayName: string }> {
  const party = await tx.party.findFirst({ where: {
    tenantId: actor.tenantId, id: customerPartyId
  }, select: {
    code: true, displayName: true, status: true,
    mergedIntoPartyId: true, privacyLevel: true, isSensitive: true
  } })
  if (!party || party.status !== 'ACTIVE' || party.mergedIntoPartyId !== null) {
    throw new RpcFault('INVALID_REQUEST')
  }
  if ((party.isSensitive || party.privacyLevel !== 'TENANT') && !sensitiveRead) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const customerRole = await tx.partyRole.findFirst({ where: {
    tenantId: actor.tenantId, partyId: customerPartyId,
    roleType: 'CUSTOMER', status: 'ACTIVE'
  }, select: { id: true } })
  if (!customerRole) throw new RpcFault('INVALID_REQUEST')
  return { code: party.code, displayName: party.displayName }
}

export async function verifySalesWarehouse(
  tx: Tx, actor: SalesActor, legalEntityId: string,
  branchId: string, warehouseId: string
): Promise<void> {
  const warehouse = await tx.warehouse.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId, branchId,
    id: warehouseId, status: 'ACTIVE', archivedAt: null,
    allowShipping: true, allowSalesFulfillment: true,
    isVirtualWarehouse: false, isQuarantineWarehouse: false
  }, select: { id: true } })
  if (!warehouse) throw new RpcFault('INVALID_REQUEST')
}
