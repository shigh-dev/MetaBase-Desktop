// src/main/modules/parties/parties.credit-terms.service.ts

import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'

import {
  isPartyCreditTermListRequest,
  isCreatePartyCreditTermRequest,
  isUpdatePartyCreditTermRequest,
  isChangePartyCreditTermStatusRequest
} from '../../../shared/contracts/party-credit-terms'

import type {
  PartyCreditTermValues,
  PartyCreditTermRecord,
  PartyCreditTermListRequest,
  PartyCreditTermListResult,
  CreatePartyCreditTermRequest,
  UpdatePartyCreditTermRequest,
  ChangePartyCreditTermStatusRequest,
  PartyCreditTermStatus
} from '../../../shared/contracts/party-credit-terms'

import {
  authorizePartiesOperation,
  PARTIES_PERMISSIONS
} from './parties.permissions'

import type { PartiesActor } from './parties.permissions'
import { appendPartyDataAudit } from './parties.lifecycle.audit'

type Tx = Prisma.TransactionClient

const termSelect = {
  id: true,
  tenantId: true,
  legalEntityId: true,
  partyId: true,
  partyAccountId: true,
  currencyCode: true,
  accountType: true,
  termCode: true,
  name: true,
  description: true,
  status: true,
  dueRule: true,
  paymentDueDays: true,
  gracePeriodDays: true,
  fixedDueDayOfMonth: true,
  creditLimitMinor: true,
  maximumOverdueMinor: true,
  maximumOverdueDays: true,
  allowPartialPayment: true,
  allowEarlyPayment: true,
  allowOverLimitWithApproval: true,
  requireApprovalForNewCredit: true,
  effectiveFrom: true,
  effectiveUntil: true,
  approvedById: true,
  approvedAt: true,
  approvalReference: true,
  activatedAt: true,
  suspendedAt: true,
  expiredAt: true,
  revokedAt: true,
  archivedAt: true,
  statusReasonCode: true,
  internalNotes: true,
  version: true,
  createdAt: true,
  updatedAt: true
} as const satisfies Prisma.PartyCreditTermSelect

type TermRow = Prisma.PartyCreditTermGetPayload<{
  select: typeof termSelect
}>

const accountSelect = {
  id: true,
  tenantId: true,
  legalEntityId: true,
  partyId: true,
  currencyCode: true,
  accountType: true,
  status: true,
  isSystemProtected: true,
  requireCreditApproval: true
} as const satisfies Prisma.PartyAccountSelect

type AccountRow = Prisma.PartyAccountGetPayload<{
  select: typeof accountSelect
}>

const allowed: Record<
  PartyCreditTermStatus,
  readonly PartyCreditTermStatus[]
> = {
  DRAFT: ['ACTIVE', 'REVOKED', 'ARCHIVED'],
  ACTIVE: ['SUSPENDED', 'EXPIRED', 'REVOKED'],
  SUSPENDED: ['ACTIVE', 'EXPIRED', 'REVOKED'],
  EXPIRED: ['ARCHIVED'],
  REVOKED: ['ARCHIVED'],
  ARCHIVED: []
}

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

function iso(date: Date | null): string | null {
  return date?.toISOString() ?? null
}

function minor(value: bigint | null): string | null {
  return value === null ? null : value.toString()
}

function toRecord(row: TermRow): PartyCreditTermRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    legalEntityId: row.legalEntityId,
    partyId: row.partyId,
    partyAccountId: row.partyAccountId,
    currencyCode: row.currencyCode,
    accountType: row.accountType,
    termCode: row.termCode,
    name: row.name,
    description: row.description,
    status: row.status,
    dueRule: row.dueRule,
    paymentDueDays: row.paymentDueDays,
    gracePeriodDays: row.gracePeriodDays,
    fixedDueDayOfMonth: row.fixedDueDayOfMonth,
    creditLimitMinor: minor(row.creditLimitMinor),
    maximumOverdueMinor: minor(row.maximumOverdueMinor),
    maximumOverdueDays: row.maximumOverdueDays,
    allowPartialPayment: row.allowPartialPayment,
    allowEarlyPayment: row.allowEarlyPayment,
    allowOverLimitWithApproval: row.allowOverLimitWithApproval,
    requireApprovalForNewCredit: row.requireApprovalForNewCredit,
    effectiveFrom: row.effectiveFrom.toISOString(),
    effectiveUntil: iso(row.effectiveUntil),
    approvedById: row.approvedById,
    approvedAt: iso(row.approvedAt),
    approvalReference: row.approvalReference,
    activatedAt: iso(row.activatedAt),
    suspendedAt: iso(row.suspendedAt),
    expiredAt: iso(row.expiredAt),
    revokedAt: iso(row.revokedAt),
    archivedAt: iso(row.archivedAt),
    statusReasonCode: row.statusReasonCode,
    internalNotes: row.internalNotes,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }
}

function normalizeText(value: string | null): string | null {
  return value?.normalize('NFKC').trim() || null
}

function writeValues(
  values: Partial<PartyCreditTermValues>
): Record<string, unknown> {
  const out: Record<string, unknown> = {}

  for (const [key, value] of Object.entries(values)) {
    if (
      key === 'name' ||
      key === 'description' ||
      key === 'internalNotes'
    ) {
      out[key] = normalizeText(value as string | null)
    } else if (
      key === 'creditLimitMinor' ||
      key === 'maximumOverdueMinor'
    ) {
      out[key] = value === null
        ? null
        : BigInt(value as string)
    } else if (
      key === 'effectiveFrom' ||
      key === 'effectiveUntil'
    ) {
      out[key] = value === null
        ? null
        : new Date(value as string)
    } else {
      out[key] = value
    }
  }

  return out
}

function mergedValues(
  current: TermRow,
  changes: Partial<PartyCreditTermValues>
): PartyCreditTermValues {
  return {
    name: current.name,
    description: current.description,
    dueRule: current.dueRule,
    paymentDueDays: current.paymentDueDays,
    gracePeriodDays: current.gracePeriodDays,
    fixedDueDayOfMonth: current.fixedDueDayOfMonth,
    creditLimitMinor: minor(current.creditLimitMinor),
    maximumOverdueMinor: minor(current.maximumOverdueMinor),
    maximumOverdueDays: current.maximumOverdueDays,
    allowPartialPayment: current.allowPartialPayment,
    allowEarlyPayment: current.allowEarlyPayment,
    allowOverLimitWithApproval: current.allowOverLimitWithApproval,
    requireApprovalForNewCredit: current.requireApprovalForNewCredit,
    effectiveFrom: current.effectiveFrom.toISOString(),
    effectiveUntil: iso(current.effectiveUntil),
    internalNotes: current.internalNotes,
    ...changes
  }
}

function validateRules(values: PartyCreditTermValues): void {
  if (
    (values.dueRule === 'FIXED_DAY_OF_MONTH') !==
    (values.fixedDueDayOfMonth !== null)
  ) invalid()

  if (
    values.effectiveUntil !== null &&
    values.effectiveUntil <= values.effectiveFrom
  ) invalid()
}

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

async function authorizeRead(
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

async function authorizeWrite(
  context: RpcContext
): Promise<PartiesActor> {
  const actor = await authorizeRead(context)

  await authorizePartiesOperation(
    context,
    PARTIES_PERMISSIONS.MANAGE
  )

  await authorizePartiesOperation(
    context,
    PARTIES_PERMISSIONS.SENSITIVE_MANAGE
  )

  return actor
}

async function requireParent(
  tx: Tx,
  tenantId: string,
  partyId: string
): Promise<{
  status: string
  isSystemProtected: boolean
}> {
  const parent = await tx.party.findFirst({
    where: {
      tenantId,
      id: partyId
    },
    select: {
      status: true,
      isSystemProtected: true
    }
  })

  if (!parent) missing()

  return parent
}

async function requireAccount(
  tx: Tx,
  actor: PartiesActor,
  partyId: string,
  partyAccountId: string
): Promise<AccountRow> {
  const account = await tx.partyAccount.findFirst({
    where: {
      tenantId: actor.tenantId,
      partyId,
      id: partyAccountId
    },
    select: accountSelect
  })

  if (!account) missing()

  return account
}

async function requireTerm(
  tx: Tx,
  actor: PartiesActor,
  partyId: string,
  accountId: string,
  termId: string
): Promise<TermRow> {
  const term = await tx.partyCreditTerm.findFirst({
    where: {
      tenantId: actor.tenantId,
      partyId,
      partyAccountId: accountId,
      id: termId
    },
    select: termSelect
  })

  if (!term) missing()

  return term
}

function ensureWritableParent(parent: {
  status: string
  isSystemProtected: boolean
}): void {
  if (
    parent.isSystemProtected ||
    parent.status !== 'ACTIVE'
  ) denied()
}

function ensureAccountActive(account: AccountRow): void {
  if (
    account.isSystemProtected ||
    account.status !== 'ACTIVE'
  ) denied()
}

async function requireBusinessRole(
  tx: Tx,
  actor: PartiesActor,
  account: AccountRow
): Promise<void> {
  const role = await tx.partyRole.findFirst({
    where: {
      tenantId: actor.tenantId,
      partyId: account.partyId,

      roleType:
        account.accountType === 'RECEIVABLE'
          ? 'CUSTOMER'
          : 'SUPPLIER',

      status: 'ACTIVE',
      archivedAt: null
    },
    select: {
      id: true
    }
  })

  if (!role) denied()
}

async function ensureNoActiveOverlap(
  tx: Tx,
  actor: PartiesActor,
  account: AccountRow,
  from: Date,
  until: Date | null,
  excludeId?: string
): Promise<void> {
  const overlaps = await tx.partyCreditTerm.findFirst({
    where: {
      tenantId: actor.tenantId,
      partyId: account.partyId,
      partyAccountId: account.id,
      status: 'ACTIVE',

      ...(excludeId
        ? { id: { not: excludeId } }
        : {}),

      ...(until
        ? { effectiveFrom: { lt: until } }
        : {}),

      OR: [
        { effectiveUntil: null },
        { effectiveUntil: { gt: from } }
      ]
    },
    select: {
      id: true
    }
  })

  if (overlaps) conflict()
}

function ensureEligibleForActivation(
  term: TermRow,
  account: AccountRow,
  now: Date
): void {
  ensureAccountActive(account)

  if (
    account.requireCreditApproval ||
    term.requireApprovalForNewCredit ||
    term.allowOverLimitWithApproval
  ) denied()

  if (term.creditLimitMinor === null) {
    invalid()
  }

  if (
    term.effectiveFrom > now ||
    (
      term.effectiveUntil !== null &&
      term.effectiveUntil <= now
    )
  ) invalid()
}

async function allocateTermCode(
  tx: Tx,
  account: AccountRow
): Promise<string> {
  let highest = 0n
  let after: string | undefined

  for (;;) {
    const rows = await tx.partyCreditTerm.findMany({
      where: {
        tenantId: account.tenantId,
        legalEntityId: account.legalEntityId,
        partyAccountId: account.id,

        termCode: {
          startsWith: 'PCT-',

          ...(after === undefined
            ? {}
            : { gt: after })
        }
      },
      select: {
        termCode: true
      },
      orderBy: {
        termCode: 'asc'
      },
      take: 250
    })

    for (const row of rows) {
      if (!/^PCT-[0-9]{1,36}$/.test(row.termCode)) {
        continue
      }

      const number = BigInt(row.termCode.slice(4))

      if (number > highest) {
        highest = number
      }
    }

    if (rows.length < 250) break

    const next = rows[rows.length - 1].termCode

    if (next === after) conflict()

    after = next
  }

  const code =
    `PCT-${(highest + 1n).toString().padStart(6, '0')}`

  if (code.length > 40) conflict()

  return code
}

export class PartyCreditTermsService {
  async list(
    context: RpcContext,
    request: PartyCreditTermListRequest
  ): Promise<PartyCreditTermListResult> {
    if (!isPartyCreditTermListRequest(request)) {
      invalid()
    }

    const actor = await authorizeRead(context)
    const db = await connectDatabase()

    await requireParent(
      db,
      actor.tenantId,
      request.partyId
    )

    await requireAccount(
      db,
      actor,
      request.partyId,
      request.partyAccountId
    )

    const where: Prisma.PartyCreditTermWhereInput = {
      tenantId: actor.tenantId,
      partyId: request.partyId,
      partyAccountId: request.partyAccountId,

      ...(request.status && request.status !== 'ALL'
        ? { status: request.status }
        : {})
    }

    const [items, total] = await Promise.all([
      db.partyCreditTerm.findMany({
        where,
        select: termSelect,
        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize,

        orderBy: [
          { createdAt: 'desc' },
          { id: 'asc' }
        ]
      }),

      db.partyCreditTerm.count({ where })
    ])

    return {
      items: items.map(toRecord),
      total,
      page: request.page,
      pageSize: request.pageSize
    }
  }

  async create(
    context: RpcContext,
    request: CreatePartyCreditTermRequest
  ): Promise<PartyCreditTermRecord> {
    if (!isCreatePartyCreditTermRequest(request)) {
      invalid()
    }

    validateRules(request)

    const actor = await authorizeWrite(context)
    const db = await connectDatabase()

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          ensureWritableParent(
            await requireParent(
              tx,
              actor.tenantId,
              request.partyId
            )
          )

          const account = await requireAccount(
            tx,
            actor,
            request.partyId,
            request.partyAccountId
          )

          ensureAccountActive(account)

          await requireBusinessRole(
            tx,
            actor,
            account
          )

          const {
            partyId: _partyId,
            partyAccountId: _partyAccountId,
            termCode: _termCode,
            ...values
          } = request

          const term = await tx.partyCreditTerm.create({
            data: {
              ...writeValues(values),

              tenantId: actor.tenantId,
              partyId: request.partyId,
              partyAccountId: account.id,
              legalEntityId: account.legalEntityId,
              currencyCode: account.currencyCode,
              accountType: account.accountType,

              termCode:
                request.termCode === undefined
                  ? await allocateTermCode(tx, account)
                  : request.termCode.trim().toUpperCase(),

              status: 'DRAFT',

              createdById: actor.userId,
              updatedById: actor.userId,
              originDeviceId: actor.deviceId
            } as Prisma.PartyCreditTermUncheckedCreateInput,

            select: termSelect
          })

          await appendPartyDataAudit(tx, actor, {
            actionCode: 'PARTY_CREDIT_TERM_CREATE',
            resourceType: 'PARTY_CREDIT_TERM',
            before: null,
            after: term,
            partyId: request.partyId,
            legalEntityId: term.legalEntityId,

            changedFields: [
              'termCode',
              'status',
              ...Object.keys(values)
            ]
          })

          return toRecord(term)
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

  async update(
    context: RpcContext,
    request: UpdatePartyCreditTermRequest
  ): Promise<PartyCreditTermRecord> {
    if (!isUpdatePartyCreditTermRequest(request)) {
      invalid()
    }

    const actor = await authorizeWrite(context)
    const db = await connectDatabase()

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          ensureWritableParent(
            await requireParent(
              tx,
              actor.tenantId,
              request.partyId
            )
          )

          const account = await requireAccount(
            tx,
            actor,
            request.partyId,
            request.partyAccountId
          )

          if (
            account.isSystemProtected ||
            !['ACTIVE', 'ON_HOLD', 'SUSPENDED'].includes(account.status)
          ) denied()

          const current = await requireTerm(
            tx,
            actor,
            request.partyId,
            account.id,
            request.termId
          )

          if (current.version !== request.version) {
            conflict()
          }

          if (
            current.status !== 'DRAFT' &&
            current.status !== 'SUSPENDED'
          ) denied()

          validateRules(
            mergedValues(current, request.changes)
          )

          const result = await tx.partyCreditTerm.updateMany({
            where: {
              tenantId: actor.tenantId,
              partyId: request.partyId,
              partyAccountId: account.id,
              id: current.id,
              version: request.version,
              status: current.status
            },

            data: {
              ...writeValues(request.changes),
              updatedById: actor.userId,
              version: { increment: 1 }
            }
          })

          if (result.count !== 1) conflict()

          const after = await requireTerm(
            tx,
            actor,
            request.partyId,
            account.id,
            request.termId
          )

          await appendPartyDataAudit(tx, actor, {
            actionCode: 'PARTY_CREDIT_TERM_UPDATE',
            resourceType: 'PARTY_CREDIT_TERM',
            before: current,
            after,
            partyId: request.partyId,
            legalEntityId: current.legalEntityId,
            changedFields: Object.keys(request.changes)
          })

          return toRecord(after)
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

  async changeStatus(
    context: RpcContext,
    request: ChangePartyCreditTermStatusRequest
  ): Promise<PartyCreditTermRecord> {
    if (!isChangePartyCreditTermStatusRequest(request)) {
      invalid()
    }

    const actor = await authorizeWrite(context)
    const db = await connectDatabase()

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          ensureWritableParent(
            await requireParent(
              tx,
              actor.tenantId,
              request.partyId
            )
          )

          const account = await requireAccount(
            tx,
            actor,
            request.partyId,
            request.partyAccountId
          )

          if (account.isSystemProtected) {
            denied()
          }

          const current = await requireTerm(
            tx,
            actor,
            request.partyId,
            account.id,
            request.termId
          )

          if (current.version !== request.version) {
            conflict()
          }

          if (!allowed[current.status].includes(request.status)) {
            invalid()
          }

          const now = new Date()

          if (request.status === 'ACTIVE') {
            ensureEligibleForActivation(
              current,
              account,
              now
            )

            await requireBusinessRole(
              tx,
              actor,
              account
            )

            await ensureNoActiveOverlap(
              tx,
              actor,
              account,
              current.effectiveFrom,
              current.effectiveUntil,
              current.id
            )
          }

          if (
            request.status === 'EXPIRED' &&
            (
              current.effectiveUntil === null ||
              current.effectiveUntil > now
            )
          ) invalid()

          const result = await tx.partyCreditTerm.updateMany({
            where: {
              tenantId: actor.tenantId,
              partyId: request.partyId,
              partyAccountId: account.id,
              id: current.id,
              version: request.version,
              status: current.status
            },

            data: {
              status: request.status,

              statusReasonCode:
                request.status === 'ACTIVE'
                  ? null
                  : request.reasonCode ?? null,

              ...(request.status === 'ACTIVE'
                ? {
                    activatedAt: now,
                    suspendedAt: null
                  }
                : {}),

              ...(request.status === 'SUSPENDED'
                ? { suspendedAt: now }
                : {}),

              ...(request.status === 'EXPIRED'
                ? { expiredAt: now }
                : {}),

              ...(request.status === 'REVOKED'
                ? { revokedAt: now }
                : {}),

              ...(request.status === 'ARCHIVED'
                ? { archivedAt: now }
                : {}),

              updatedById: actor.userId,
              version: { increment: 1 }
            }
          })

          if (result.count !== 1) conflict()

          const after = await requireTerm(
            tx,
            actor,
            request.partyId,
            account.id,
            request.termId
          )

          await appendPartyDataAudit(tx, actor, {
            actionCode: 'PARTY_CREDIT_TERM_STATUS_CHANGE',
            resourceType: 'PARTY_CREDIT_TERM',
            before: current,
            after,
            partyId: request.partyId,
            legalEntityId: current.legalEntityId,

            changedFields: [
              'status',
              'statusReasonCode'
            ]
          })

          return toRecord(after)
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

export const partyCreditTermsService =
  new PartyCreditTermsService()