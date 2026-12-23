// src/main/modules/parties/parties.lifecycle.service.ts

import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'

import type { RpcContext } from '../../platform/ipc/rpc-router'

import {
  PARTY_DEPENDENCY_KEYS,
  partyArchiveBlockers,
  isPartyLifecycleGetRequest,
  isPartyVerificationRequest,
  isPartyArchiveRequest,
  isPartyMergeRequest
} from '../../../shared/contracts/party-lifecycle'

import type {
  PartyDependencyKey,
  PartyLifecycleGetRequest,
  PartyLifecycleSnapshot,
  PartyVerificationRequest,
  PartyArchiveRequest,
  PartyMergeRequest
} from '../../../shared/contracts/party-lifecycle'

import {
  PARTIES_PERMISSIONS,
  authorizePartiesOperation
} from './parties.permissions'

import type { PartiesActor } from './parties.permissions'

import {
  appendPartyLifecycleAudit,
  appendPartyDataAudit
} from './parties.lifecycle.audit'

type Tx = Prisma.TransactionClient

const relationCountSelect = {
  contacts: true,
  addresses: true,
  roles: true,
  outgoingRelationships: true,
  incomingRelationships: true,
  accounts: true,
  creditTerms: true,
  salesOrders: true,
  salesInvoices: true,
  salesReturns: true,
  deliveryNotes: true,
  purchaseOrders: true,
  purchaseInvoices: true,
  purchaseReturns: true,
  payments: true,
  refunds: true,
  expenses: true,
  mergedParties: true
} as const satisfies Prisma.PartyCountOutputTypeSelect

const lifecycleSelect = {
  id: true,
  tenantId: true,
  type: true,
  status: true,
  version: true,
  privacyLevel: true,
  isSensitive: true,
  isSystemProtected: true,
  verificationStatus: true,
  verificationReference: true,
  verifiedAt: true,
  verificationExpiresAt: true,
  mergedIntoPartyId: true,
  mergeReasonCode: true,
  mergedAt: true,
  archivedAt: true,

  roles: {
    where: {
      isSystemProtected: true
    },
    select: {
      id: true
    },
    take: 1
  },

  _count: {
    select: relationCountSelect
  }
} as const satisfies Prisma.PartySelect

type LifecycleRow = Prisma.PartyGetPayload<{
  select: typeof lifecycleSelect
}>

function invalid(): never {
  throw new RpcFault('INVALID_PAYLOAD')
}

function denied(): never {
  throw new RpcFault('ACCESS_DENIED')
}

function missing(): never {
  throw new RpcFault('INVALID_REQUEST')
}

function conflict(): never {
  throw new RpcFault('CONFLICT')
}

function mapFailure(error: unknown): never {
  if (error instanceof RpcFault) {
    throw error
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') conflict()
    if (error.code === 'P2003') invalid()
    if (error.code === 'P2025') missing()

    if (error.code === 'P2034') {
      throw new RpcFault('BUSY')
    }
  }

  throw error
}

function blockers(
  row: LifecycleRow
): PartyDependencyKey[] {
  return PARTY_DEPENDENCY_KEYS.filter(
    (key) => row._count[key] > 0
  )
}

function archiveBlockers(
  row: LifecycleRow
): PartyDependencyKey[] {
  return partyArchiveBlockers(
    row._count,
    row.roles.length > 0
  )
}

function retirementEligible(
  row: LifecycleRow
): boolean {
  return !row.isSystemProtected &&
    row.archivedAt === null &&
    row.mergedIntoPartyId === null &&
    row.mergedAt === null &&
    (
      row.status === 'DRAFT' ||
      row.status === 'INACTIVE'
    ) &&
    row.verificationStatus !== 'PENDING'
}

function canArchive(row: LifecycleRow): boolean {
  return retirementEligible(row) &&
    archiveBlockers(row).length === 0
}

function canMergeSource(row: LifecycleRow): boolean {
  return retirementEligible(row) &&
    blockers(row).length === 0
}

function snapshot(
  row: LifecycleRow
): PartyLifecycleSnapshot {
  return {
    partyId: row.id,
    tenantId: row.tenantId,
    version: row.version,
    status: row.status,
    verificationStatus: row.verificationStatus,
    verificationReference: row.verificationReference,
    verifiedAt: row.verifiedAt?.toISOString() ?? null,
    verificationExpiresAt:
      row.verificationExpiresAt?.toISOString() ?? null,

    mergedIntoPartyId: row.mergedIntoPartyId,
    mergeReasonCode: row.mergeReasonCode,
    mergedAt: row.mergedAt?.toISOString() ?? null,
    archivedAt: row.archivedAt?.toISOString() ?? null,

    isSystemProtected: row.isSystemProtected,

    blockers: blockers(row),
    archiveBlockers: archiveBlockers(row),

    canArchive: canArchive(row),
    canMergeSource: canMergeSource(row)
  }
}

async function findParty(
  tx: Tx,
  tenantId: string,
  partyId: string
): Promise<LifecycleRow> {
  const row = await tx.party.findFirst({
    where: {
      id: partyId,
      tenantId
    },

    select: lifecycleSelect
  })

  if (!row) missing()

  return row
}

async function readActor(
  context: RpcContext
): Promise<PartiesActor> {
  const actor = await authorizePartiesOperation(
    context,
    PARTIES_PERMISSIONS.VIEW
  )

  await authorizePartiesOperation(
    context,
    PARTIES_PERMISSIONS.SENSITIVE_VIEW
  )

  return actor
}

async function writeActor(
  context: RpcContext
): Promise<PartiesActor> {
  const actor = await authorizePartiesOperation(
    context,
    PARTIES_PERMISSIONS.MANAGE
  )

  await authorizePartiesOperation(
    context,
    PARTIES_PERMISSIONS.STATUS_MANAGE
  )

  await authorizePartiesOperation(
    context,
    PARTIES_PERMISSIONS.SENSITIVE_VIEW
  )

  await authorizePartiesOperation(
    context,
    PARTIES_PERMISSIONS.SENSITIVE_MANAGE
  )

  return actor
}

function requireVersion(
  row: LifecycleRow,
  version: number
): void {
  if (row.version !== version) {
    conflict()
  }
}

function requireEditable(
  row: LifecycleRow
): void {
  if (
    row.isSystemProtected ||
    row.archivedAt !== null ||
    row.mergedIntoPartyId !== null ||
    row.mergedAt !== null ||
    row.status === 'BLOCKED' ||
    row.status === 'MERGED' ||
    row.status === 'ARCHIVED'
  ) denied()
}

async function deactivateRetiredRoles(
  tx: Tx,
  actor: PartiesActor,
  partyId: string,
  now: Date
): Promise<void> {
  const roles = await tx.partyRole.findMany({
    where: {
      tenantId: actor.tenantId,
      partyId,
      status: {
        in: ['ACTIVE', 'SUSPENDED']
      }
    },

    select: {
      id: true,
      tenantId: true,
      version: true,
      status: true,
      isSystemProtected: true
    }
  })

  if (roles.some((role) => role.isSystemProtected)) {
    denied()
  }

  for (const role of roles) {
    const updated = await tx.partyRole.updateMany({
      where: {
        id: role.id,
        tenantId: actor.tenantId,
        partyId,
        version: role.version,
        status: role.status,
        isSystemProtected: false
      },

      data: {
        status: 'INACTIVE',
        statusReasonCode: 'PARTY_ARCHIVED',
        deactivatedAt: now,
        isPreferred: false,
        updatedById: actor.userId,

        version: {
          increment: 1
        }
      }
    })

    if (updated.count !== 1) {
      conflict()
    }

    const after = await tx.partyRole.findFirst({
      where: {
        id: role.id,
        tenantId: actor.tenantId,
        partyId
      },

      select: {
        id: true,
        tenantId: true,
        version: true,
        status: true
      }
    })

    if (!after) {
      conflict()
    }

    await appendPartyDataAudit(tx, actor, {
      actionCode: 'PARTY_ROLE_STATUS_CHANGE',
      resourceType: 'PARTY_ROLE',
      before: role,
      after,
      partyId,

      changedFields: [
        'status',
        'statusReasonCode',
        'deactivatedAt',
        'isPreferred'
      ]
    })
  }
}

// Delete only sales drafts with no posting evidence; never delete another
// party's documents just because they reference the same invoice or product.
async function purgeCustomerDrafts(tx: Tx, actor: PartiesActor, partyId: string): Promise<void> {
  const scope = { tenantId: actor.tenantId, customerPartyId: partyId }
  const [orders, deliveries, invoices, returns] = await Promise.all([
    tx.salesOrder.findMany({ where: scope, include: { lines: true }, take: 201 }),
    tx.deliveryNote.findMany({ where: scope, include: { lines: true }, take: 201 }),
    tx.salesInvoice.findMany({ where: scope, include: { lines: true }, take: 201 }),
    tx.salesReturn.findMany({ where: scope, include: { lines: true }, take: 201 })
  ])
  if ([orders, deliveries, invoices, returns].some(rows => rows.length > 200)) denied()
  if (orders.some(r => r.status !== 'DRAFT' || r.confirmedAt || r.firstReservedAt || r.firstDeliveredAt ||
    r.firstInvoicedAt || r.confirmedLineCount || r.reservedLineCount || r.deliveredLineCount || r.invoicedLineCount ||
    r.lines.some(l => l.status !== 'DRAFT' || l.confirmedQuantityScaled || l.reservedQuantityScaled ||
      l.allocatedQuantityScaled || l.deliveredQuantityScaled || l.invoicedQuantityScaled)) ||
    deliveries.some(r => r.status !== 'DRAFT' || r.firstPostedAt || r.postedAt || r.deliveredAt || r.postedLineCount ||
      r.lines.some(l => l.status !== 'DRAFT' || l.postedAt || l.sourceStockMovementId || l.postedQuantityScaled)) ||
    invoices.some(r => r.status !== 'DRAFT' || r.postedAt || r.postedById || r.postedLineCount || r.firstPaymentAt ||
      r.lastPaymentAt || r.lastReturnAt || r.lastReconciledAt || r.lines.some(l => l.status !== 'DRAFT' || l.postedAt || l.reversedAt)) ||
    returns.some(r => r.status !== 'DRAFT' || r.postedAt || r.postedById || r.postedLineCount || r.lastRefundAt ||
      r.lastSettledAt || r.lastReconciledAt || r.lines.some(l => l.status !== 'DRAFT' || l.postedAt || l.reversedAt))) denied()
  const orderIds = orders.map(r => r.id), deliveryIds = deliveries.map(r => r.id),
    invoiceIds = invoices.map(r => r.id), returnIds = returns.map(r => r.id)
  const ids = [...orderIds, ...deliveryIds, ...invoiceIds, ...returnIds]
  const tenant = { tenantId: actor.tenantId }
  if (ids.length) {
    const [movements, journals, payments, allocations, reservations, stockAllocations] = await Promise.all([
      tx.stockMovement.count({ where: { ...tenant, OR: [
        { sourceDocumentId: { in: ids } }, { salesInvoiceId: { in: invoiceIds } }, { salesReturnId: { in: returnIds } }
      ] } }),
      tx.journalEntry.count({ where: { ...tenant, OR: [
        { sourceDocumentId: { in: ids } }, { salesInvoiceId: { in: invoiceIds } }, { salesReturnId: { in: returnIds } }
      ] } }),
      tx.payment.count({ where: { ...tenant, sourceDocumentId: { in: ids } } }),
      tx.paymentAllocation.count({ where: { ...tenant, OR: [
        { sourceDocumentId: { in: ids } }, { salesInvoiceId: { in: invoiceIds } }, { salesReturnId: { in: returnIds } }
      ] } }),
      tx.stockReservation.count({ where: { ...tenant, sourceDocumentId: { in: ids } } }),
      tx.stockAllocation.count({ where: { ...tenant, sourceDocumentId: { in: ids } } })
    ])
    if (movements || journals || payments || allocations || reservations || stockAllocations) denied()
  }
  // Deletes in dependency order; unexpected foreign references fail the transaction.
  await tx.salesReturnLine.deleteMany({ where: { ...tenant, salesReturnId: { in: returnIds } } })
  await tx.salesReturn.deleteMany({ where: { ...scope, id: { in: returnIds } } })
  await tx.salesInvoiceCurrencyTotal.deleteMany({ where: { ...tenant, salesInvoiceId: { in: invoiceIds } } })
  await tx.salesInvoiceLine.deleteMany({ where: { ...tenant, salesInvoiceId: { in: invoiceIds } } })
  await tx.salesInvoice.deleteMany({ where: { ...scope, id: { in: invoiceIds } } })
  await tx.deliveryNoteLine.deleteMany({ where: { ...tenant, deliveryNoteId: { in: deliveryIds } } })
  await tx.deliveryNote.deleteMany({ where: { ...scope, id: { in: deliveryIds } } })
  await tx.salesOrderLine.deleteMany({ where: { ...tenant, salesOrderId: { in: orderIds } } })
  await tx.salesOrder.deleteMany({ where: { ...scope, id: { in: orderIds } } })
}

export class PartyLifecycleService {
  // Unused or draft-only customers may be erased; posted ledgers require a separate replay workflow.
  async deleteCustomer(context: RpcContext, request: PartyArchiveRequest) {
    if (!isPartyArchiveRequest(request)) invalid()
    const actor = await writeActor(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async tx => {
        const row = await findParty(tx, actor.tenantId, request.partyId)
        requireVersion(row, request.version)
        if (row.isSystemProtected || row.roles.length || row.verificationStatus === 'PENDING' ||
          row.mergedIntoPartyId !== null || row.mergedAt !== null || row.status === 'MERGED') denied()
        const scope = { tenantId: actor.tenantId, partyId: row.id }
        const roles = await tx.partyRole.findMany({ where: scope, select: { roleType: true } })
        if (!roles.some(role => role.roleType === 'CUSTOMER')) denied()
        const localRelations: readonly PartyDependencyKey[] = [
          'contacts', 'addresses', 'roles', 'outgoingRelationships',
          'incomingRelationships', 'accounts', 'creditTerms',
          'salesOrders', 'salesInvoices', 'salesReturns', 'deliveryNotes'
        ]
        if (blockers(row).some(key => !localRelations.includes(key))) denied()
        await purgeCustomerDrafts(tx, actor, row.id)
        const accounts = await tx.partyAccount.findMany({
          where: scope,
          select: { isSystemProtected: true, openingBalanceMinor: true,
            openingBalanceDate: true, openingBalanceReference: true,
            lastActivityAt: true, lastReconciledAt: true, lastReconciliationReference: true,
            _count: { select: { balanceSnapshots: true, statementSnapshots: true,
              payments: true, paymentAllocations: true, refunds: true, journalLines: true, openingDocuments: true } } }
        })
        if (accounts.some(a => a.isSystemProtected || a.openingBalanceMinor !== 0n ||
          a.openingBalanceDate || a.openingBalanceReference || a.lastActivityAt ||
          a.lastReconciledAt || a.lastReconciliationReference ||
          Object.values(a._count).some(n => n !== 0))) denied()
        await tx.partyCreditTerm.deleteMany({ where: scope })
        await tx.partyAccount.deleteMany({ where: scope })
        await tx.partyRelationship.deleteMany({ where: { tenantId: actor.tenantId,
          OR: [{ sourcePartyId: row.id }, { targetPartyId: row.id }] } })
        await tx.partyContact.deleteMany({ where: scope })
        await tx.partyAddress.deleteMany({ where: scope })
        await tx.partyRole.deleteMany({ where: scope })
        const changed = await tx.party.deleteMany({ where: { id: row.id,
          tenantId: actor.tenantId, version: request.version, isSystemProtected: false } })
        if (changed.count !== 1) conflict()
        const after = { id: row.id, tenantId: actor.tenantId, version: row.version + 1, status: 'DELETED' }
        await appendPartyDataAudit(tx, actor, { actionCode: 'PARTY_DELETE', resourceType: 'PARTY',
          before: row, after, partyId: row.id, changedFields: ['status', 'version'] })
        return { partyId: row.id, version: after.version, status: 'DELETED' as const }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20000 })
    } catch (error: unknown) { return mapFailure(error) }
  }

  async get(
    context: RpcContext,
    request: PartyLifecycleGetRequest
  ): Promise<PartyLifecycleSnapshot> {
    if (!isPartyLifecycleGetRequest(request)) {
      invalid()
    }

    const actor = await readActor(context)
    const db = await connectDatabase()

    return snapshot(
      await findParty(
        db,
        actor.tenantId,
        request.partyId
      )
    )
  }

  async verification(
    context: RpcContext,
    request: PartyVerificationRequest
  ): Promise<PartyLifecycleSnapshot> {
    if (!isPartyVerificationRequest(request)) {
      invalid()
    }

    const actor = await writeActor(context)
    const db = await connectDatabase()

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          const current = await findParty(
            tx,
            actor.tenantId,
            request.partyId
          )

          requireEditable(current)
          requireVersion(current, request.version)

          const now = new Date()

          let values: Prisma.PartyUpdateManyMutationInput

          switch (request.action) {
            case 'REQUEST':
              if (
                !['UNVERIFIED', 'REJECTED', 'EXPIRED']
                  .includes(current.verificationStatus)
              ) invalid()

              values = {
                verificationStatus: 'PENDING',
                verificationReference: null,
                verifiedAt: null,
                verificationExpiresAt: null
              }
              break

            case 'VERIFY':
              if (
                current.verificationStatus !== 'PENDING' ||
                !request.reference
              ) invalid()

              if (
                request.expiresAt &&
                new Date(request.expiresAt) <= now
              ) invalid()

              values = {
                verificationStatus: 'VERIFIED',
                verificationReference: request.reference,
                verifiedAt: now,

                verificationExpiresAt:
                  request.expiresAt
                    ? new Date(request.expiresAt)
                    : null
              }
              break

            case 'REJECT':
              if (
                current.verificationStatus !== 'PENDING' ||
                !request.reference
              ) invalid()

              values = {
                verificationStatus: 'REJECTED',
                verificationReference: request.reference,
                verifiedAt: null,
                verificationExpiresAt: null
              }
              break

            case 'EXPIRE':
              if (
                current.verificationStatus !== 'VERIFIED' ||
                !current.verificationExpiresAt ||
                current.verificationExpiresAt > now
              ) invalid()

              values = {
                verificationStatus: 'EXPIRED'
              }
              break

            default:
              return invalid()
          }

          const updated = await tx.party.updateMany({
            where: {
              tenantId: actor.tenantId,
              id: current.id,
              version: request.version
            },

            data: {
              ...values,
              updatedById: actor.userId,

              version: {
                increment: 1
              }
            }
          })

          if (updated.count !== 1) conflict()

          const result = await findParty(
            tx,
            actor.tenantId,
            current.id
          )

          await appendPartyLifecycleAudit(tx, actor, {
            actionCode: `PARTY_VERIFICATION_${request.action}`,
            before: current,
            after: result
          })

          return snapshot(result)
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error: unknown) {
      return mapFailure(error)
    }
  }

  async archive(
    context: RpcContext,
    request: PartyArchiveRequest
  ): Promise<PartyLifecycleSnapshot> {
    if (!isPartyArchiveRequest(request)) {
      invalid()
    }

    const actor = await writeActor(context)
    const db = await connectDatabase()

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          const current = await findParty(
            tx,
            actor.tenantId,
            request.partyId
          )

          requireVersion(current, request.version)

          if (!canArchive(current)) {
            denied()
          }

          const now = new Date()

          await deactivateRetiredRoles(
            tx,
            actor,
            current.id,
            now
          )

          const updated = await tx.party.updateMany({
            where: {
              tenantId: actor.tenantId,
              id: current.id,
              version: request.version,
              status: current.status,
              archivedAt: null
            },

            data: {
              status: 'ARCHIVED',
              archivedAt: now,
              updatedById: actor.userId,

              version: {
                increment: 1
              }
            }
          })

          if (updated.count !== 1) {
            conflict()
          }

          const result = await findParty(
            tx,
            actor.tenantId,
            current.id
          )

          await appendPartyLifecycleAudit(tx, actor, {
            actionCode: 'PARTY_ARCHIVE',
            before: current,
            after: result
          })

          return snapshot(result)
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error: unknown) {
      return mapFailure(error)
    }
  }

  async merge(
    context: RpcContext,
    request: PartyMergeRequest
  ): Promise<PartyLifecycleSnapshot> {
    if (!isPartyMergeRequest(request)) {
      invalid()
    }

    const actor = await writeActor(context)
    const db = await connectDatabase()

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          const source = await findParty(
            tx,
            actor.tenantId,
            request.sourcePartyId
          )

          const target = await findParty(
            tx,
            actor.tenantId,
            request.targetPartyId
          )

          requireVersion(source, request.sourceVersion)
          requireVersion(target, request.targetVersion)

          if (
            !canMergeSource(source) ||
            source.type !== target.type ||
            target.isSystemProtected ||
            target.status !== 'ACTIVE' ||
            target.archivedAt !== null ||
            target.mergedIntoPartyId !== null ||
            target.mergedAt !== null
          ) denied()

          const targetChanged = await tx.party.updateMany({
            where: {
              tenantId: actor.tenantId,
              id: target.id,
              version: request.targetVersion,
              status: 'ACTIVE',
              archivedAt: null
            },

            data: {
              updatedById: actor.userId,

              version: {
                increment: 1
              }
            }
          })

          if (targetChanged.count !== 1) {
            conflict()
          }

          const sourceChanged = await tx.party.updateMany({
            where: {
              tenantId: actor.tenantId,
              id: source.id,
              version: request.sourceVersion
            },

            data: {
              status: 'MERGED',
              mergedIntoPartyId: target.id,
              mergeReasonCode: request.reasonCode,
              mergedAt: new Date(),
              updatedById: actor.userId,

              version: {
                increment: 1
              }
            }
          })

          if (sourceChanged.count !== 1) {
            conflict()
          }

          const resultSource = await findParty(
            tx,
            actor.tenantId,
            source.id
          )

          const resultTarget = await findParty(
            tx,
            actor.tenantId,
            target.id
          )

          await appendPartyLifecycleAudit(tx, actor, {
            actionCode: 'PARTY_MERGE_SOURCE',
            before: source,
            after: resultSource,
            reasonCode: request.reasonCode,
            relatedPartyId: target.id
          })

          await appendPartyLifecycleAudit(tx, actor, {
            actionCode: 'PARTY_MERGE_TARGET',
            before: target,
            after: resultTarget,
            reasonCode: request.reasonCode,
            relatedPartyId: source.id
          })

          return snapshot(resultSource)
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error: unknown) {
      return mapFailure(error)
    }
  }
}

export const partyLifecycleService =
  new PartyLifecycleService()