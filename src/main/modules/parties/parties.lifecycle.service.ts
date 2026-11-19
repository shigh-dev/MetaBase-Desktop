import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import {
  PARTY_DEPENDENCY_KEYS,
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
import { PARTIES_PERMISSIONS, authorizePartiesOperation } from './parties.permissions'
import type { PartiesActor } from './parties.permissions'
import { appendPartyLifecycleAudit } from './parties.lifecycle.audit'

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
  _count: { select: relationCountSelect }
} as const satisfies Prisma.PartySelect

type LifecycleRow = Prisma.PartyGetPayload<{ select: typeof lifecycleSelect }>

function invalid(): never { throw new RpcFault('INVALID_PAYLOAD') }
function denied(): never { throw new RpcFault('ACCESS_DENIED') }
function missing(): never { throw new RpcFault('INVALID_REQUEST') }
function conflict(): never { throw new RpcFault('CONFLICT') }

function mapFailure(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') conflict()
    if (error.code === 'P2003') invalid()
    if (error.code === 'P2025') missing()
    if (error.code === 'P2034') throw new RpcFault('BUSY')
  }
  throw error
}

function blockers(row: LifecycleRow): PartyDependencyKey[] {
  return PARTY_DEPENDENCY_KEYS.filter((key) => row._count[key] > 0)
}

function canRetire(row: LifecycleRow): boolean {
  return !row.isSystemProtected && row.archivedAt === null &&
    row.mergedIntoPartyId === null && row.mergedAt === null &&
    (row.status === 'DRAFT' || row.status === 'INACTIVE') &&
    row.verificationStatus !== 'PENDING' && blockers(row).length === 0
}

function snapshot(row: LifecycleRow): PartyLifecycleSnapshot {
  const blocked = blockers(row)
  return {
    partyId: row.id,
    tenantId: row.tenantId,
    version: row.version,
    status: row.status,
    verificationStatus: row.verificationStatus,
    verificationReference: row.verificationReference,
    verifiedAt: row.verifiedAt?.toISOString() ?? null,
    verificationExpiresAt: row.verificationExpiresAt?.toISOString() ?? null,
    mergedIntoPartyId: row.mergedIntoPartyId,
    mergeReasonCode: row.mergeReasonCode,
    mergedAt: row.mergedAt?.toISOString() ?? null,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    isSystemProtected: row.isSystemProtected,
    blockers: blocked,
    canArchive: canRetire(row),
    canMergeSource: canRetire(row)
  }
}

async function findParty(tx: Tx, tenantId: string, partyId: string): Promise<LifecycleRow> {
  const row = await tx.party.findFirst({
    where: { id: partyId, tenantId },
    select: lifecycleSelect
  })
  if (!row) missing()
  return row
}

async function readActor(context: RpcContext): Promise<PartiesActor> {
  const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.VIEW)
  await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
  return actor
}

async function writeActor(context: RpcContext): Promise<PartiesActor> {
  const actor = await authorizePartiesOperation(context, PARTIES_PERMISSIONS.MANAGE)
  await authorizePartiesOperation(context, PARTIES_PERMISSIONS.STATUS_MANAGE)
  await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
  await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_MANAGE)
  return actor
}

function requireVersion(row: LifecycleRow, version: number): void {
  if (row.version !== version) conflict()
}

function requireEditable(row: LifecycleRow): void {
  if (row.isSystemProtected || row.archivedAt !== null ||
      row.mergedIntoPartyId !== null || row.mergedAt !== null ||
      row.status === 'BLOCKED' || row.status === 'MERGED' ||
      row.status === 'ARCHIVED') denied()
}

export class PartyLifecycleService {
  async get(context: RpcContext, request: PartyLifecycleGetRequest): Promise<PartyLifecycleSnapshot> {
    if (!isPartyLifecycleGetRequest(request)) invalid()
    const actor = await readActor(context)
    const db = await connectDatabase()
    return snapshot(await findParty(db, actor.tenantId, request.partyId))
  }

  async verification(context: RpcContext, request: PartyVerificationRequest): Promise<PartyLifecycleSnapshot> {
    if (!isPartyVerificationRequest(request)) invalid()
    const actor = await writeActor(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx: Tx) => {
        const current = await findParty(tx, actor.tenantId, request.partyId)
        requireEditable(current)
        requireVersion(current, request.version)
        const now = new Date()
        let values: Prisma.PartyUpdateManyMutationInput
        switch (request.action) {
          case 'REQUEST':
            if (!['UNVERIFIED', 'REJECTED', 'EXPIRED'].includes(current.verificationStatus)) invalid()
            values = {
              verificationStatus: 'PENDING', verificationReference: null,
              verifiedAt: null, verificationExpiresAt: null
            }
            break
          case 'VERIFY':
            if (current.verificationStatus !== 'PENDING' || !request.reference) invalid()
            if (request.expiresAt && new Date(request.expiresAt) <= now) invalid()
            values = {
              verificationStatus: 'VERIFIED',
              verificationReference: request.reference,
              verifiedAt: now,
              verificationExpiresAt: request.expiresAt ? new Date(request.expiresAt) : null
            }
            break
          case 'REJECT':
            if (current.verificationStatus !== 'PENDING' || !request.reference) invalid()
            values = {
              verificationStatus: 'REJECTED',
              verificationReference: request.reference,
              verifiedAt: null, verificationExpiresAt: null
            }
            break
          case 'EXPIRE':
            if (current.verificationStatus !== 'VERIFIED' || !current.verificationExpiresAt ||
                current.verificationExpiresAt > now) invalid()
            values = { verificationStatus: 'EXPIRED' }
            break
          default:
            return invalid()
        }
        const updated = await tx.party.updateMany({
          where: { tenantId: actor.tenantId, id: current.id, version: request.version },
          data: { ...values, updatedById: actor.userId, version: { increment: 1 } }
        })
        if (updated.count !== 1) conflict()
        const result = await findParty(tx, actor.tenantId, current.id)
        await appendPartyLifecycleAudit(tx, actor, {
          actionCode: `PARTY_VERIFICATION_${request.action}`,
          before: current,
          after: result
        })
        return snapshot(result)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapFailure(error) }
  }

  async archive(context: RpcContext, request: PartyArchiveRequest): Promise<PartyLifecycleSnapshot> {
    if (!isPartyArchiveRequest(request)) invalid()
    const actor = await writeActor(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx: Tx) => {
        const current = await findParty(tx, actor.tenantId, request.partyId)
        requireVersion(current, request.version)
        if (!canRetire(current)) denied()
        const updated = await tx.party.updateMany({
          where: { tenantId: actor.tenantId, id: current.id, version: request.version },
          data: {
            status: 'ARCHIVED', archivedAt: new Date(),
            updatedById: actor.userId, version: { increment: 1 }
          }
        })
        if (updated.count !== 1) conflict()
        const result = await findParty(tx, actor.tenantId, current.id)
        await appendPartyLifecycleAudit(tx, actor, {
          actionCode: 'PARTY_ARCHIVE',
          before: current,
          after: result
        })
        return snapshot(result)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapFailure(error) }
  }

  async merge(context: RpcContext, request: PartyMergeRequest): Promise<PartyLifecycleSnapshot> {
    if (!isPartyMergeRequest(request)) invalid()
    const actor = await writeActor(context)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async (tx: Tx) => {
        const source = await findParty(tx, actor.tenantId, request.sourcePartyId)
        const target = await findParty(tx, actor.tenantId, request.targetPartyId)
        requireVersion(source, request.sourceVersion)
        requireVersion(target, request.targetVersion)
        if (!canRetire(source) || source.type !== target.type ||
            target.isSystemProtected || target.status !== 'ACTIVE' ||
            target.archivedAt !== null || target.mergedIntoPartyId !== null ||
            target.mergedAt !== null) denied()
        const targetChanged = await tx.party.updateMany({
          where: {
            tenantId: actor.tenantId, id: target.id, version: request.targetVersion,
            status: 'ACTIVE', archivedAt: null
          },
          data: { updatedById: actor.userId, version: { increment: 1 } }
        })
        if (targetChanged.count !== 1) conflict()
        const sourceChanged = await tx.party.updateMany({
          where: { tenantId: actor.tenantId, id: source.id, version: request.sourceVersion },
          data: {
            status: 'MERGED', mergedIntoPartyId: target.id,
            mergeReasonCode: request.reasonCode, mergedAt: new Date(),
            updatedById: actor.userId, version: { increment: 1 }
          }
        })
        if (sourceChanged.count !== 1) conflict()
        const resultSource = await findParty(tx, actor.tenantId, source.id)
        const resultTarget = await findParty(tx, actor.tenantId, target.id)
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
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return mapFailure(error) }
  }
}

export const partyLifecycleService = new PartyLifecycleService()
