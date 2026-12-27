import type { Prisma } from '../../../../generated/prisma/client'

export function selectableCatalogUnits(tenantId: string): Prisma.UnitWhereInput {
  return { OR: [{ tenantId, ownerKey: tenantId }, { tenantId: null }],
    tenantVisibility: { none: { tenantId, hidden: true } } }
}

export async function requireSelectableUnit(tx: Prisma.TransactionClient, tenantId: string, unitId: string) {
  return tx.unit.findFirst({ where: { id: unitId, status: 'ACTIVE', archivedAt: null,
    AND: [selectableCatalogUnits(tenantId)] } })
}
