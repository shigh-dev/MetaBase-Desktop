// src/main/modules/parties/parties.accounts.service.ts

import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'

import type { RpcContext } from '../../platform/ipc/rpc-router'

import {
  isPartyAccountListRequest,
  isPartyAccountOptionsRequest,
  isCreatePartyAccountRequest,
  isUpdatePartyAccountRequest,
  isChangePartyAccountStatusRequest
} from '../../../shared/contracts/party-accounts'

import type {
  PartyAccountListRequest,
  PartyAccountOptionsRequest,
  PartyAccountOptions,
  PartyAccountListResult,
  PartyAccountRecord,
  PartyAccountValues,
  PartyAccountStatus,
  PartyAccountType,
  CreatePartyAccountRequest,
  UpdatePartyAccountRequest,
  ChangePartyAccountStatusRequest
} from '../../../shared/contracts/party-accounts'

import {
  authorizePartiesOperation,
  PARTIES_PERMISSIONS
} from './parties.permissions'

import type { PartiesActor } from './parties.permissions'

import { appendPartyDataAudit } from './parties.lifecycle.audit'

type Tx = Prisma.TransactionClient

const accountSelect = {
  id: true,
  tenantId: true,
  legalEntityId: true,
  partyId: true,
  currencyCode: true,

  legalEntity: {
    select: {
      name: true
    }
  },

  currency: {
    select: {
      minorUnits: true
    }
  },

  ledgerAccountId: true,
  accountCode: true,
  accountType: true,
  status: true,
  name: true,
  description: true,
  internalNotes: true,
  allowPartialSettlement: true,
  allowOverpayment: true,
  requireCreditApproval: true,
  isSystemProtected: true,
  openingBalanceMinor: true,
  openingBalanceDate: true,
  openingBalanceReference: true,
  lastActivityAt: true,
  lastReconciledAt: true,
  statusReasonCode: true,
  holdReasonCode: true,
  version: true,
  openedAt: true,
  closedAt: true,
  suspendedAt: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true
} as const satisfies Prisma.PartyAccountSelect

type AccountRow = Prisma.PartyAccountGetPayload<{
  select: typeof accountSelect
}>

type PartyParent = {
  readonly status: string
  readonly isSystemProtected: boolean
}

const transitions: Record<
  PartyAccountStatus,
  readonly PartyAccountStatus[]
> = {
  ACTIVE: ['ON_HOLD', 'SUSPENDED'],
  ON_HOLD: ['ACTIVE', 'SUSPENDED'],
  SUSPENDED: ['ACTIVE', 'ON_HOLD'],
  CLOSED: [],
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

function asIso(value: Date | null): string | null {
  return value?.toISOString() ?? null
}

function toRecord(row: AccountRow): PartyAccountRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    legalEntityId: row.legalEntityId,
    partyId: row.partyId,
    currencyCode: row.currencyCode,

    legalEntityName: row.legalEntity.name,
    currencyMinorUnits: row.currency.minorUnits,

    ledgerAccountId: row.ledgerAccountId,
    accountCode: row.accountCode,
    accountType: row.accountType,
    status: row.status,
    name: row.name,
    description: row.description,
    internalNotes: row.internalNotes,
    allowPartialSettlement: row.allowPartialSettlement,
    allowOverpayment: row.allowOverpayment,
    requireCreditApproval: row.requireCreditApproval,
    isSystemProtected: row.isSystemProtected,

    openingBalanceMinor: row.openingBalanceMinor.toString(),
    openingBalanceDate: asIso(row.openingBalanceDate),
    openingBalanceReference: row.openingBalanceReference,
    lastActivityAt: asIso(row.lastActivityAt),
    lastReconciledAt: asIso(row.lastReconciledAt),

    statusReasonCode: row.statusReasonCode,
    holdReasonCode: row.holdReasonCode,

    version: row.version,

    openedAt: row.openedAt.toISOString(),
    closedAt: asIso(row.closedAt),
    suspendedAt: asIso(row.suspendedAt),
    archivedAt: asIso(row.archivedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }
}

function normalized(values: PartyAccountValues): PartyAccountValues {
  return {
    ...(Object.hasOwn(values, 'name')
      ? {
          name: values.name?.normalize('NFKC').trim() || null
        }
      : {}),

    ...(Object.hasOwn(values, 'description')
      ? {
          description:
            values.description?.normalize('NFKC').trim() || null
        }
      : {}),

    ...(Object.hasOwn(values, 'internalNotes')
      ? {
          internalNotes:
            values.internalNotes?.normalize('NFKC').trim() || null
        }
      : {}),

    ...(Object.hasOwn(values, 'allowPartialSettlement')
      ? {
          allowPartialSettlement: values.allowPartialSettlement
        }
      : {}),

    ...(Object.hasOwn(values, 'allowOverpayment')
      ? {
          allowOverpayment: values.allowOverpayment
        }
      : {}),

    ...(Object.hasOwn(values, 'requireCreditApproval')
      ? {
          requireCreditApproval: values.requireCreditApproval
        }
      : {})
  }
}

function mapFailure(error: unknown): never {
  if (error instanceof RpcFault) throw error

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

async function getParent(
  tx: Tx,
  tenantId: string,
  partyId: string
): Promise<PartyParent> {
  const row = await tx.party.findFirst({
    where: {
      tenantId,
      id: partyId
    },
    select: {
      status: true,
      isSystemProtected: true
    }
  })

  if (!row) missing()

  return row
}

function ensureParentWritable(
  parent: PartyParent,
  requireActive: boolean
): void {
  if (
    parent.isSystemProtected ||
    ['BLOCKED', 'MERGED', 'ARCHIVED'].includes(parent.status)
  ) denied()

  if (requireActive && parent.status !== 'ACTIVE') {
    denied()
  }
}

async function getAccount(
  tx: Tx,
  actor: PartiesActor,
  partyId: string,
  id: string
): Promise<AccountRow> {
  const row = await tx.partyAccount.findFirst({
    where: {
      id,
      tenantId: actor.tenantId,
      partyId
    },
    select: accountSelect
  })

  if (!row) missing()

  return row
}

async function validateLegalEntity(
  tx: Tx,
  tenantId: string,
  legalEntityId: string
): Promise<void> {
  const row = await tx.legalEntity.findFirst({
    where: {
      id: legalEntityId,
      tenantId,
      status: 'ACTIVE',
      archivedAt: null
    },
    select: {
      id: true
    }
  })

  if (!row) invalid()
}

async function validateCurrency(
  tx: Tx,
  currencyCode: string
): Promise<void> {
  const row = await tx.currency.findUnique({
    where: {
      code: currencyCode
    },
    select: {
      status: true,
      minorUnits: true
    }
  })

  if (
    !row ||
    row.status !== 'ACTIVE' ||
    row.minorUnits < 0
  ) invalid()
}

async function validateBusinessRole(
  tx: Tx,
  tenantId: string,
  partyId: string,
  accountType: PartyAccountType
): Promise<void> {
  const row = await tx.partyRole.findFirst({
    where: {
      tenantId,
      partyId,

      roleType:
        accountType === 'RECEIVABLE'
          ? 'CUSTOMER'
          : 'SUPPLIER',

      status: 'ACTIVE',
      archivedAt: null
    },
    select: {
      id: true
    }
  })

  if (!row) invalid()
}

async function allocateCode(
  tx: Tx,
  tenantId: string,
  legalEntityId: string
): Promise<string> {
  let highest = 0n
  let after: string | undefined

  for (;;) {
    const rows = await tx.partyAccount.findMany({
      where: {
        tenantId,
        legalEntityId,

        accountCode: {
          startsWith: 'PAC-',

          ...(after === undefined
            ? {}
            : { gt: after })
        }
      },

      select: {
        accountCode: true
      },

      orderBy: {
        accountCode: 'asc'
      },

      take: 250
    })

    for (const row of rows) {
      if (!/^PAC-[0-9]{1,36}$/.test(row.accountCode)) {
        continue
      }

      const value = BigInt(row.accountCode.slice(4))

      if (value > highest) {
        highest = value
      }
    }

    if (rows.length < 250) break

    const next = rows[rows.length - 1].accountCode

    if (next === after) conflict()

    after = next
  }

  const code =
    `PAC-${(highest + 1n).toString().padStart(6, '0')}`

  if (code.length > 40) conflict()

  return code
}

export class PartyAccountsService {
  async options(
    context: RpcContext,
    request: PartyAccountOptionsRequest
  ): Promise<PartyAccountOptions> {
    if (!isPartyAccountOptionsRequest(request)) {
      invalid()
    }

    const actor = await authorizeRead(context)

    const db = await connectDatabase()

    await getParent(
      db,
      actor.tenantId,
      request.partyId
    )

    const [entities, currencies, tenantSettings, roles] =
      await Promise.all([
        db.legalEntity.findMany({
          where: {
            tenantId: actor.tenantId,
            status: 'ACTIVE',
            archivedAt: null
          },

          select: {
            id: true,
            name: true,

            legalEntitySettings: {
              select: {
                defaultCurrencyCode: true
              }
            }
          },

          orderBy: [
            { name: 'asc' },
            { id: 'asc' }
          ],

          take: 501
        }),

        db.currency.findMany({
          where: {
            status: 'ACTIVE',

            minorUnits: {
              gte: 0,
              lte: 9
            }
          },

          select: {
            code: true,
            name: true,
            minorUnits: true
          },

          orderBy: {
            code: 'asc'
          },

          take: 501
        }),

        db.tenantSettings.findUnique({
          where: {
            tenantId: actor.tenantId
          },
          select: {
            defaultCurrencyCode: true
          }
        }),

        db.partyRole.findMany({
          where: {
            tenantId: actor.tenantId,
            partyId: request.partyId,
            status: 'ACTIVE',
            archivedAt: null
          },
          select: {
            roleType: true
          }
        })
      ])

    if (
      entities.length > 500 ||
      currencies.length > 500
    ) {
      throw new RpcFault('UNAVAILABLE')
    }

    const validCodes = new Set(
      currencies.map((currency) => currency.code)
    )

    const accountTypes: PartyAccountType[] = []

    if (roles.some((role) => role.roleType === 'CUSTOMER')) {
      accountTypes.push('RECEIVABLE')
    }

    if (roles.some((role) => role.roleType === 'SUPPLIER')) {
      accountTypes.push('PAYABLE')
    }

    return {
      entities: entities.map((entity) => ({
        id: entity.id,
        name: entity.name,

        defaultCurrencyCode: [
          entity.legalEntitySettings?.defaultCurrencyCode,
          tenantSettings?.defaultCurrencyCode
        ].find(
          (code): code is string =>
            typeof code === 'string' &&
            validCodes.has(code)
        ) ?? null
      })),

      currencies,
      accountTypes
    }
  }

  async list(
    context: RpcContext,
    request: PartyAccountListRequest
  ): Promise<PartyAccountListResult> {
    if (!isPartyAccountListRequest(request)) {
      invalid()
    }

    const actor = await authorizeRead(context)

    const db = await connectDatabase()

    await getParent(db, actor.tenantId, request.partyId)

    const where: Prisma.PartyAccountWhereInput = {
      tenantId: actor.tenantId,
      partyId: request.partyId,

      ...(request.accountType &&
        request.accountType !== 'ALL'
        ? { accountType: request.accountType }
        : {}),

      ...(request.status && request.status !== 'ALL'
        ? { status: request.status }
        : {}),

      ...(request.legalEntityId
        ? { legalEntityId: request.legalEntityId }
        : {})
    }

    const [rows, total] = await Promise.all([
      db.partyAccount.findMany({
        where,
        select: accountSelect,

        orderBy: [
          { createdAt: 'desc' },
          { id: 'asc' }
        ],

        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),

      db.partyAccount.count({ where })
    ])

    return {
      items: rows.map(toRecord),
      total,
      page: request.page,
      pageSize: request.pageSize
    }
  }

  async create(
    context: RpcContext,
    request: CreatePartyAccountRequest
  ): Promise<PartyAccountRecord> {
    if (!isCreatePartyAccountRequest(request)) {
      invalid()
    }

    const actor = await authorizeWrite(context)

    const db = await connectDatabase()

    const values = normalized(request)

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          const parent = await getParent(
            tx,
            actor.tenantId,
            request.partyId
          )

          ensureParentWritable(parent, true)

          await validateLegalEntity(
            tx,
            actor.tenantId,
            request.legalEntityId
          )

          await validateCurrency(
            tx,
            request.currencyCode
          )

          await validateBusinessRole(
            tx,
            actor.tenantId,
            request.partyId,
            request.accountType
          )

          const row = await tx.partyAccount.create({
            data: {
              tenantId: actor.tenantId,
              legalEntityId: request.legalEntityId,
              partyId: request.partyId,
              currencyCode: request.currencyCode,

              accountCode:
                request.accountCode === undefined
                  ? await allocateCode(
                      tx,
                      actor.tenantId,
                      request.legalEntityId
                    )
                  : request.accountCode.toUpperCase(),

              accountType: request.accountType,
              status: 'ACTIVE',

              ledgerAccountId: null,
              openingBalanceMinor: 0n,

              ...values,

              createdById: actor.userId,
              updatedById: actor.userId,
              originDeviceId: actor.deviceId
            },

            select: accountSelect
          })

          await appendPartyDataAudit(tx, actor, {
            actionCode: 'PARTY_ACCOUNT_CREATE',
            resourceType: 'PARTY_ACCOUNT',
            before: null,
            after: row,
            partyId: request.partyId,
            legalEntityId: row.legalEntityId,

            changedFields: [
              'accountCode',
              'accountType',
              'currencyCode',
              'status',
              ...Object.keys(values)
            ]
          })

          return toRecord(row)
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
    request: UpdatePartyAccountRequest
  ): Promise<PartyAccountRecord> {
    if (!isUpdatePartyAccountRequest(request)) {
      invalid()
    }

    const actor = await authorizeWrite(context)

    const changes = normalized(request.changes)

    const db = await connectDatabase()

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          const parent = await getParent(
            tx,
            actor.tenantId,
            request.partyId
          )

          ensureParentWritable(parent, true)

          const current = await getAccount(
            tx,
            actor,
            request.partyId,
            request.partyAccountId
          )

          if (
            current.isSystemProtected ||
            current.status === 'CLOSED' ||
            current.status === 'ARCHIVED'
          ) denied()

          if (current.version !== request.version) {
            conflict()
          }

          const result = await tx.partyAccount.updateMany({
            where: {
              id: current.id,
              tenantId: actor.tenantId,
              partyId: request.partyId,
              version: request.version,
              status: current.status,
              isSystemProtected: false
            },

            data: {
              ...changes,
              updatedById: actor.userId,

              version: {
                increment: 1
              }
            }
          })

          if (result.count !== 1) conflict()

          const after = await getAccount(
            tx,
            actor,
            request.partyId,
            request.partyAccountId
          )

          await appendPartyDataAudit(tx, actor, {
            actionCode: 'PARTY_ACCOUNT_UPDATE',
            resourceType: 'PARTY_ACCOUNT',
            before: current,
            after,
            partyId: request.partyId,
            legalEntityId: current.legalEntityId,
            changedFields: Object.keys(changes)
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
    request: ChangePartyAccountStatusRequest
  ): Promise<PartyAccountRecord> {
    if (!isChangePartyAccountStatusRequest(request)) {
      invalid()
    }

    const actor = await authorizeWrite(context)

    const db = await connectDatabase()

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          const parent = await getParent(
            tx,
            actor.tenantId,
            request.partyId
          )

          ensureParentWritable(
            parent,
            request.status === 'ACTIVE'
          )

          const current = await getAccount(
            tx,
            actor,
            request.partyId,
            request.partyAccountId
          )

          if (
            current.isSystemProtected ||
            current.version !== request.version
          ) {
            if (current.isSystemProtected) denied()

            conflict()
          }

          if (
            !transitions[current.status].includes(request.status)
          ) invalid()

          if (request.status === 'ACTIVE') {
            await validateLegalEntity(
              tx,
              actor.tenantId,
              current.legalEntityId
            )

            await validateCurrency(
              tx,
              current.currencyCode
            )

            await validateBusinessRole(
              tx,
              actor.tenantId,
              request.partyId,
              current.accountType
            )
          }

          const now = new Date()

          const result = await tx.partyAccount.updateMany({
            where: {
              id: current.id,
              tenantId: actor.tenantId,
              partyId: request.partyId,
              version: request.version,
              status: current.status,
              isSystemProtected: false
            },

            data: {
              status: request.status,

              statusReasonCode:
                request.status === 'ACTIVE'
                  ? null
                  : request.reasonCode ?? null,

              holdReasonCode:
                request.status === 'ON_HOLD'
                  ? request.reasonCode ?? null
                  : null,

              suspendedAt:
                request.status === 'SUSPENDED'
                  ? now
                  : null,

              updatedById: actor.userId,

              version: {
                increment: 1
              }
            }
          })

          if (result.count !== 1) conflict()

          const after = await getAccount(
            tx,
            actor,
            request.partyId,
            request.partyAccountId
          )

          await appendPartyDataAudit(tx, actor, {
            actionCode: 'PARTY_ACCOUNT_STATUS_CHANGE',
            resourceType: 'PARTY_ACCOUNT',
            before: current,
            after,
            partyId: request.partyId,
            legalEntityId: current.legalEntityId,

            changedFields: [
              'status',
              'statusReasonCode',
              'holdReasonCode',
              'suspendedAt'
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

export const partyAccountsService = new PartyAccountsService()