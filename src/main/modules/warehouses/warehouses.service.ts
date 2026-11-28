// src/main/modules/warehouses/warehouses.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import { authSessionService } from '../auth/auth.session'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'

import {
  isCreateWarehouseRequest,
  isUpdateWarehouseRequest,
  isWarehouseIdRequest,
  isWarehouseListRequest,
  isWarehouseStatusRequest,
  isWarehouseRegistrationScope,
  nextWarehouseCode,
  MAX_WAREHOUSE_SEQUENCE_ROWS,
  WAREHOUSE_EDIT_VALIDATORS,
  CENTRAL_WAREHOUSE_KEY,
  readCentralWarehouseId,
  isCentralWarehouseEligible,
  isWarehouseCentralRequest
} from '../../../shared/contracts/warehouses'

import type {
  CreateWarehouseRequest,
  WarehouseEditableFields,
  WarehouseIdRequest,
  WarehouseListRequest,
  WarehouseListResult,
  WarehouseRecord,
  WarehouseStatusRequest,
  UpdateWarehouseRequest,
  WarehouseRegistrationScope,
  WarehouseRegistrationPreview,
  WarehouseCentralRequest,
  WarehouseCentralState
} from '../../../shared/contracts/warehouses'

import { isWarehouseRecord } from '../../../shared/contracts/warehouse-validation'

import type { WarehouseJsonValue } from '../../../shared/contracts/warehouse-validation'

import {
  authorizeWarehouseOperation,
  WAREHOUSE_PERMISSIONS
} from './warehouses.permission-definitions'

import type { WarehouseActor } from './warehouses.permission-definitions'

import {
  canChangeWarehouseStatus,
  isWarehouseConfigurationConsistent,
  mayEditWarehouse,
  requiresWarehouseEmptyDependencyCheck
} from './warehouses.policies'

import { assertWarehouseMayArchive, assertWarehouseMayClose } from './warehouses.dependencies'

import { appendWarehouseAudit } from './warehouses.audit'

type Tx = Prisma.TransactionClient

const warehouseSelect = {
  id: true,
  tenantId: true,
  legalEntityId: true,
  branchId: true,
  code: true,
  name: true,
  normalizedName: true,
  description: true,
  type: true,
  status: true,
  isDefault: true,
  isSystemProtected: true,
  allowReceiving: true,
  allowShipping: true,
  allowTransfers: true,
  allowReservations: true,
  allowSalesFulfillment: true,
  allowPurchaseReceiving: true,
  requireLocationTracking: true,
  requireBinTracking: true,
  allowMixedProducts: true,
  allowMixedLots: true,
  isQuarantineWarehouse: true,
  isVirtualWarehouse: true,
  capacityWeightGrams: true,
  capacityVolumeCubicMm: true,
  capacityPalletCount: true,
  addressLine1: true,
  addressLine2: true,
  district: true,
  city: true,
  province: true,
  countryCode: true,
  latitudeE7: true,
  longitudeE7: true,
  contactPersonName: true,
  contactPhone: true,
  contactEmail: true,
  operatingHours: true,
  operationalSettings: true,
  operationalSettingsVersion: true,
  externalReference: true,
  sourceKey: true,
  sortOrder: true,
  version: true,
  statusReasonCode: true,
  activatedAt: true,
  pausedAt: true,
  closedAt: true,
  archivedAt: true,
  lastStockCountAt: true,
  lastReconciledAt: true,
  lastActivityAt: true,
  createdAt: true,
  updatedAt: true
} as const satisfies Prisma.WarehouseSelect

type WarehouseRow = Prisma.WarehouseGetPayload<{
  select: typeof warehouseSelect
}>

const privateFields = new Set<keyof WarehouseEditableFields>([
  'addressLine1',
  'addressLine2',
  'district',
  'city',
  'province',
  'countryCode',
  'latitudeE7',
  'longitudeE7',
  'contactPersonName',
  'contactPhone',
  'contactEmail',
  'operatingHours',
  'operationalSettings',
  'capacityWeightGrams',
  'capacityVolumeCubicMm',
  'capacityPalletCount'
])

const fixedAfterActivation = new Set<keyof WarehouseEditableFields>([
  'type',
  'isQuarantineWarehouse',
  'isVirtualWarehouse',
  'requireLocationTracking',
  'requireBinTracking'
])

function fail(code: 'INVALID_PAYLOAD' | 'INVALID_REQUEST' | 'ACCESS_DENIED' | 'CONFLICT'): never {
  throw new RpcFault(code)
}

function mapFailure(error: unknown): never {
  if (error instanceof RpcFault) throw error

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002' || error.code === 'P2034') {
      return fail('CONFLICT')
    }

    if (error.code === 'P2003' || error.code === 'P2025') {
      return fail('INVALID_REQUEST')
    }
  }

  throw error
}

function normalizeLabel(text: string): string {
  return text.normalize('NFKC').replace(/\s+/g, ' ').trim()
}

function normalizeOptional(text: string | null): string | null {
  if (text === null) return null

  return text.normalize('NFKC').trim() || null
}

function readJson(value: unknown): WarehouseJsonValue | null {
  return value === null || value === undefined
    ? null
    : (JSON.parse(JSON.stringify(value)) as WarehouseJsonValue)
}

function toRecord(row: WarehouseRow, canViewPrivate: boolean): WarehouseRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    legalEntityId: row.legalEntityId,
    branchId: row.branchId,
    code: row.code,
    name: row.name,
    normalizedName: row.normalizedName,
    description: row.description,
    type: row.type,
    status: row.status,
    isDefault: row.isDefault,
    isSystemProtected: row.isSystemProtected,
    allowReceiving: row.allowReceiving,
    allowShipping: row.allowShipping,
    allowTransfers: row.allowTransfers,
    allowReservations: row.allowReservations,
    allowSalesFulfillment: row.allowSalesFulfillment,
    allowPurchaseReceiving: row.allowPurchaseReceiving,
    requireLocationTracking: row.requireLocationTracking,
    requireBinTracking: row.requireBinTracking,
    allowMixedProducts: row.allowMixedProducts,
    allowMixedLots: row.allowMixedLots,
    isQuarantineWarehouse: row.isQuarantineWarehouse,
    isVirtualWarehouse: row.isVirtualWarehouse,

    capacityWeightGrams: canViewPrivate ? (row.capacityWeightGrams?.toString() ?? null) : null,
    capacityVolumeCubicMm: canViewPrivate ? (row.capacityVolumeCubicMm?.toString() ?? null) : null,
    capacityPalletCount: canViewPrivate ? row.capacityPalletCount : null,

    addressLine1: canViewPrivate ? row.addressLine1 : null,
    addressLine2: canViewPrivate ? row.addressLine2 : null,
    district: canViewPrivate ? row.district : null,
    city: canViewPrivate ? row.city : null,
    province: canViewPrivate ? row.province : null,
    countryCode: canViewPrivate ? row.countryCode : null,
    latitudeE7: canViewPrivate ? row.latitudeE7 : null,
    longitudeE7: canViewPrivate ? row.longitudeE7 : null,
    contactPersonName: canViewPrivate ? row.contactPersonName : null,
    contactPhone: canViewPrivate ? row.contactPhone : null,
    contactEmail: canViewPrivate ? row.contactEmail : null,
    operatingHours: canViewPrivate ? readJson(row.operatingHours) : null,
    operationalSettings: canViewPrivate ? readJson(row.operationalSettings) : null,
    operationalSettingsVersion: row.operationalSettingsVersion,
    externalReference: canViewPrivate ? row.externalReference : null,
    sourceKey: canViewPrivate ? row.sourceKey : null,

    sortOrder: row.sortOrder,
    version: row.version,
    statusReasonCode: row.statusReasonCode,
    activatedAt: row.activatedAt?.toISOString() ?? null,
    pausedAt: row.pausedAt?.toISOString() ?? null,
    closedAt: row.closedAt?.toISOString() ?? null,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    lastStockCountAt: row.lastStockCountAt?.toISOString() ?? null,
    lastReconciledAt: row.lastReconciledAt?.toISOString() ?? null,
    lastActivityAt: row.lastActivityAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }
}

function editableData(fields: WarehouseEditableFields): Prisma.WarehouseUncheckedUpdateManyInput {
  const output: Record<string, unknown> = {}

  for (const [key, value] of Object.entries(fields)) {
    if (key === 'name' && typeof value === 'string') {
      const name = normalizeLabel(value)

      if (!WAREHOUSE_EDIT_VALIDATORS.name(name)) {
        fail('INVALID_PAYLOAD')
      }

      output.name = name
      output.normalizedName = name.toLowerCase()
    } else if (key === 'operatingHours' || key === 'operationalSettings') {
      output[key] =
        value === null
          ? Prisma.DbNull
          : (JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue)
    } else if (key === 'capacityWeightGrams' || key === 'capacityVolumeCubicMm') {
      output[key] = value === null ? null : BigInt(value as string)
    } else if (typeof value === 'string' && key !== 'type') {
      output[key] = normalizeOptional(value)
    } else {
      output[key] = value
    }
  }

  return output as Prisma.WarehouseUncheckedUpdateManyInput
}

function validateConfiguration(value: {
  type: WarehouseRow['type']
  requireLocationTracking: boolean
  requireBinTracking: boolean
  isVirtualWarehouse: boolean
  isQuarantineWarehouse: boolean
  latitudeE7: number | null
  longitudeE7: number | null
}): void {
  if (
    !isWarehouseConfigurationConsistent(value) ||
    (value.type === 'QUARANTINE') !== value.isQuarantineWarehouse
  )
    fail('INVALID_PAYLOAD')
}

function validateDefault(value: { status: string; type: string; isDefault: boolean }): void {
  if (
    value.isDefault &&
    (value.status !== 'ACTIVE' ||
      !['MAIN', 'RETAIL_BACKROOM', 'DISTRIBUTION', 'WHOLESALE'].includes(value.type))
  )
    fail('INVALID_REQUEST')
}

function scopeWhere(row: { tenantId: string; legalEntityId: string; branchId: string }) {
  return {
    tenantId: row.tenantId,
    legalEntityId: row.legalEntityId,
    branchId: row.branchId
  }
}

async function getWarehouse(tx: Tx, tenantId: string, id: string): Promise<WarehouseRow> {
  const row = await tx.warehouse.findFirst({
    where: { tenantId, id },
    select: warehouseSelect
  })

  if (!row) fail('INVALID_REQUEST')

  return row
}

async function canViewSensitive(
  context: RpcContext,
  row: { legalEntityId: string; branchId: string }
): Promise<boolean> {
  try {
    await authorizeWarehouseOperation(
      context,
      WAREHOUSE_PERMISSIONS.SENSITIVE_VIEW,
      row.legalEntityId,
      row.branchId
    )

    return true
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false

    throw error
  }
}

async function requireSensitiveManage(
  context: RpcContext,
  row: { legalEntityId: string; branchId: string }
): Promise<void> {
  await authorizeWarehouseOperation(
    context,
    WAREHOUSE_PERMISSIONS.SENSITIVE_MANAGE,
    row.legalEntityId,
    row.branchId
  )
}

function touchesPrivate(changes: WarehouseEditableFields): boolean {
  return Object.keys(changes).some((field) =>
    privateFields.has(field as keyof WarehouseEditableFields)
  )
}

async function assertActiveParents(
  tx: Tx,
  tenantId: string,
  legalEntityId: string,
  branchId: string
): Promise<void> {
  const [tenant, entity, branch] = await Promise.all([
    tx.tenant.findFirst({
      where: {
        id: tenantId,
        status: 'ACTIVE',
        archivedAt: null
      },
      select: { id: true }
    }),

    tx.legalEntity.findFirst({
      where: {
        tenantId,
        id: legalEntityId,
        status: 'ACTIVE',
        archivedAt: null
      },
      select: { id: true }
    }),

    tx.branch.findFirst({
      where: {
        tenantId,
        legalEntityId,
        id: branchId,
        status: 'ACTIVE',
        archivedAt: null
      },
      select: { id: true }
    })
  ])

  if (!tenant || !entity || !branch) {
    fail('INVALID_REQUEST')
  }
}

async function assertOperationalReadiness(tx: Tx, warehouse: WarehouseRow): Promise<void> {
  validateConfiguration(warehouse)

  if (warehouse.requireLocationTracking) {
    const locations = await tx.storageLocation.count({
      where: {
        ...scopeWhere(warehouse),
        warehouseId: warehouse.id,
        status: 'ACTIVE'
      }
    })

    if (!locations) fail('INVALID_REQUEST')
  }

  if (warehouse.requireBinTracking) {
    const bins = await tx.storageBin.count({
      where: {
        ...scopeWhere(warehouse),
        warehouseId: warehouse.id,
        status: 'ACTIVE',
        storageLocation: { status: 'ACTIVE' }
      }
    })

    if (!bins) fail('INVALID_REQUEST')
  }
}

async function clearOtherDefaults(
  tx: Tx,
  actor: WarehouseActor,
  warehouse: Pick<WarehouseRow, 'tenantId' | 'legalEntityId' | 'branchId' | 'id'>
): Promise<void> {
  const others = await tx.warehouse.findMany({
    where: {
      ...scopeWhere(warehouse),
      isDefault: true,
      id: { not: warehouse.id }
    },
    select: warehouseSelect
  })

  for (const other of others) {
    if (other.isSystemProtected) fail('CONFLICT')

    const changed = await tx.warehouse.updateMany({
      where: {
        ...scopeWhere(other),
        id: other.id,
        version: other.version,
        isDefault: true
      },
      data: {
        isDefault: false,
        updatedById: actor.userId,
        version: { increment: 1 }
      }
    })

    if (changed.count !== 1) fail('CONFLICT')

    const updated = await getWarehouse(tx, actor.tenantId, other.id)

    await appendWarehouseAudit(tx, actor, {
      resourceType: 'WAREHOUSE',
      actionCode: 'WAREHOUSE_DEFAULT_CLEARED',
      before: other,
      after: updated,
      legalEntityId: other.legalEntityId,
      branchId: other.branchId,
      changedFields: ['isDefault']
    })
  }
}

async function requireAuthenticatedPrincipal(context: RpcContext): Promise<string> {
  if (context.principal.kind !== 'session') {
    fail('ACCESS_DENIED')
  }

  const principal = context.principal

  const current = await authSessionService.requireAuthenticated(context.senderId)

  if (
    current.userId !== principal.userId ||
    current.tenantId !== principal.tenantId ||
    current.deviceId !== principal.deviceId ||
    current.sessionId !== principal.sessionId
  )
    fail('ACCESS_DENIED')

  return principal.tenantId
}

function sameActor(a: WarehouseActor, b: WarehouseActor): void {
  if (
    a.tenantId !== b.tenantId ||
    a.userId !== b.userId ||
    a.membershipId !== b.membershipId ||
    a.sessionId !== b.sessionId ||
    a.deviceId !== b.deviceId
  )
    fail('ACCESS_DENIED')
}

async function registrationCanActivate(
  context: RpcContext,
  actor: WarehouseActor,
  scope: WarehouseRegistrationScope
): Promise<boolean> {
  let other: WarehouseActor

  try {
    other = await authorizeWarehouseOperation(
      context,
      WAREHOUSE_PERMISSIONS.STATUS_MANAGE,
      scope.legalEntityId,
      scope.branchId
    )
  } catch (error: unknown) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false

    throw error
  }

  sameActor(actor, other)

  return true
}

async function allocateWarehouseCode(
  tx: Tx,
  tenantId: string,
  scope: WarehouseRegistrationScope
): Promise<string> {
  const rows = await tx.warehouse.findMany({
    where: {
      tenantId,
      legalEntityId: scope.legalEntityId,
      branchId: scope.branchId,
      code: { startsWith: 'WHS-' }
    },
    select: { code: true },
    take: MAX_WAREHOUSE_SEQUENCE_ROWS + 1
  })

  const code = nextWarehouseCode(rows.map((row) => row.code))

  if (code === null) fail('CONFLICT')

  return code
}

async function centralSettings(tx: Tx, row: Pick<WarehouseRow, 'tenantId' | 'legalEntityId'>) {
  const settings = await tx.legalEntitySettings.findFirst({
    where: {
      tenantId: row.tenantId,
      legalEntityId: row.legalEntityId
    },
    select: {
      id: true,
      tenantId: true,
      version: true,
      inventorySettings: true,
      inventorySettingsVersion: true
    }
  })

  if (!settings) fail('CONFLICT')

  const centralId = readCentralWarehouseId(settings.inventorySettings)

  if (centralId === undefined) fail('CONFLICT')

  return { settings, centralId }
}

function eligible(
  row: Pick<
    WarehouseRow,
    | 'status'
    | 'type'
    | 'archivedAt'
    | 'isVirtualWarehouse'
    | 'isQuarantineWarehouse'
    | 'allowReceiving'
    | 'allowShipping'
    | 'allowTransfers'
    | 'requireLocationTracking'
    | 'requireBinTracking'
  >
): boolean {
  return isCentralWarehouseEligible({
    ...row,
    archivedAt: row.archivedAt?.toISOString() ?? null
  })
}

export class WarehousesService {
  async central(
    context: RpcContext,
    request: WarehouseCentralRequest
  ): Promise<WarehouseCentralState> {
    if (!isWarehouseCentralRequest(request)) {
      fail('INVALID_PAYLOAD')
    }

    const tenantId = await requireAuthenticatedPrincipal(context)
    const db = await connectDatabase()

    const before = await getWarehouse(db, tenantId, request.warehouseId)

    const actor = await authorizeWarehouseOperation(
      context,
      WAREHOUSE_PERMISSIONS.VIEW,
      before.legalEntityId,
      before.branchId
    )

    if (request.action === 'SET') {
      sameActor(
        actor,
        await authorizeFeatureOperation(context, 'settings.manage', { scope: 'TENANT' })
      )

      sameActor(
        actor,
        await authorizeWarehouseOperation(
          context,
          WAREHOUSE_PERMISSIONS.MANAGE,
          before.legalEntityId,
          before.branchId
        )
      )

      sameActor(
        actor,
        await authorizeWarehouseOperation(
          context,
          WAREHOUSE_PERMISSIONS.STATUS_MANAGE,
          before.legalEntityId,
          before.branchId
        )
      )
    }

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          const row = await getWarehouse(tx, tenantId, request.warehouseId)

          if (
            row.legalEntityId !== before.legalEntityId ||
            row.branchId !== before.branchId ||
            row.version !== request.version
          )
            fail('CONFLICT')

          const { settings, centralId } = await centralSettings(tx, row)

          let selected = centralId
          let settingsVersion = settings.version

          if (request.action === 'SET') {
            if (request.settingsVersion !== settings.version) {
              fail('CONFLICT')
            }

            if (!eligible(row)) fail('INVALID_REQUEST')

            await assertActiveParents(tx, tenantId, row.legalEntityId, row.branchId)

            if (selected !== row.id) {
              if (
                settings.version >= 2_147_483_647 ||
                settings.inventorySettingsVersion >= 2_147_483_647
              )
                fail('CONFLICT')

              const previous = settings.inventorySettings

              if (previous !== null && !isWarehouseRecord(previous)) fail('CONFLICT')

              const next = {
                ...(previous ?? {}),
                [CENTRAL_WAREHOUSE_KEY]: row.id
              } as Prisma.InputJsonObject

              const updated = await tx.legalEntitySettings.updateMany({
                where: {
                  id: settings.id,
                  tenantId,
                  legalEntityId: row.legalEntityId,
                  version: settings.version,
                  inventorySettingsVersion: settings.inventorySettingsVersion
                },
                data: {
                  inventorySettings: next,
                  version: { increment: 1 },
                  inventorySettingsVersion: { increment: 1 }
                }
              })

              if (updated.count !== 1) fail('CONFLICT')

              await appendWarehouseAudit(tx, actor, {
                resourceType: 'LEGAL_ENTITY_SETTINGS',
                actionCode: 'WAREHOUSE_CENTRAL_SET',

                before: {
                  id: settings.id,
                  tenantId,
                  version: settings.version,
                  status: centralId === null ? 'UNCONFIGURED' : 'CONFIGURED',
                  centralWarehouseId: centralId
                },

                after: {
                  id: settings.id,
                  tenantId,
                  version: settings.version + 1,
                  status: 'CONFIGURED',
                  centralWarehouseId: row.id
                },

                legalEntityId: row.legalEntityId,
                branchId: row.branchId,
                warehouseId: row.id,
                changedFields: ['inventorySettings', 'inventorySettingsVersion']
              })

              selected = row.id
              settingsVersion++
            }
          }

          return {
            id: row.id,
            tenantId,
            legalEntityId: row.legalEntityId,
            branchId: row.branchId,
            warehouseVersion: row.version,
            settingsVersion,
            configured: selected !== null,
            isCentral: selected === row.id,
            eligible: eligible(row)
          }
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error: unknown) {
      return mapFailure(error)
    }
  }

  async list(context: RpcContext, request: WarehouseListRequest): Promise<WarehouseListResult> {
    if (!isWarehouseListRequest(request)) {
      fail('INVALID_PAYLOAD')
    }

    const tenantId = await requireAuthenticatedPrincipal(context)
    const db = await connectDatabase()

    const candidates = await db.branch.findMany({
      where: {
        tenantId,
        ...(request.legalEntityId ? { legalEntityId: request.legalEntityId } : {}),
        ...(request.branchId ? { id: request.branchId } : {})
      },
      select: { id: true, legalEntityId: true },
      orderBy: { id: 'asc' },
      take: 501
    })

    if (candidates.length > 500) fail('INVALID_REQUEST')

    const allowed: Array<{
      legalEntityId: string
      branchId: string
      canViewPrivate: boolean
    }> = []

    for (const candidate of candidates) {
      try {
        await authorizeWarehouseOperation(
          context,
          WAREHOUSE_PERMISSIONS.VIEW,
          candidate.legalEntityId,
          candidate.id
        )

        allowed.push({
          legalEntityId: candidate.legalEntityId,
          branchId: candidate.id,
          canViewPrivate: await canViewSensitive(context, {
            legalEntityId: candidate.legalEntityId,
            branchId: candidate.id
          })
        })
      } catch (error: unknown) {
        if (!(error instanceof RpcFault && error.code === 'ACCESS_DENIED')) throw error
      }
    }

    if (!allowed.length) {
      return {
        items: [],
        total: 0,
        page: request.page,
        pageSize: request.pageSize
      }
    }

    const term = request.search?.trim() ?? ''

    const where: Prisma.WarehouseWhereInput = {
      tenantId,

      OR: allowed.map((item) => ({
        legalEntityId: item.legalEntityId,
        branchId: item.branchId
      })),

      ...(request.type && request.type !== 'ALL' ? { type: request.type } : {}),

      ...(request.status && request.status !== 'ALL' ? { status: request.status } : {}),

      ...(term
        ? {
            AND: [
              {
                OR: [
                  { code: { contains: term } },
                  { name: { contains: term } },
                  {
                    normalizedName: {
                      contains: normalizeLabel(term).toLowerCase()
                    }
                  }
                ]
              }
            ]
          }
        : {})
    }

    const [rows, total] = await Promise.all([
      db.warehouse.findMany({
        where,
        select: warehouseSelect,
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),

      db.warehouse.count({ where })
    ])

    const scopes = new Map(
      allowed.map((item) => [`${item.legalEntityId}:${item.branchId}`, item.canViewPrivate])
    )

    return {
      items: rows.map((row: WarehouseRow) =>
        toRecord(row, scopes.get(`${row.legalEntityId}:${row.branchId}`) === true)
      ),
      total,
      page: request.page,
      pageSize: request.pageSize
    }
  }

  async get(context: RpcContext, request: WarehouseIdRequest): Promise<WarehouseRecord | null> {
    if (!isWarehouseIdRequest(request)) {
      fail('INVALID_PAYLOAD')
    }

    const tenantId = await requireAuthenticatedPrincipal(context)
    const db = await connectDatabase()

    const row = await db.warehouse.findFirst({
      where: { tenantId, id: request.warehouseId },
      select: warehouseSelect
    })

    if (!row) return null

    await authorizeWarehouseOperation(
      context,
      WAREHOUSE_PERMISSIONS.VIEW,
      row.legalEntityId,
      row.branchId
    )

    return toRecord(row, await canViewSensitive(context, row))
  }

  async preview(
    context: RpcContext,
    request: WarehouseRegistrationScope
  ): Promise<WarehouseRegistrationPreview> {
    if (!isWarehouseRegistrationScope(request)) {
      fail('INVALID_PAYLOAD')
    }

    const actor = await authorizeWarehouseOperation(
      context,
      WAREHOUSE_PERMISSIONS.MANAGE,
      request.legalEntityId,
      request.branchId
    )

    const canActivate = await registrationCanActivate(context, actor, request)

    const db = await connectDatabase()

    return db.$transaction(
      async (tx: Tx) => {
        await assertActiveParents(tx, actor.tenantId, request.legalEntityId, request.branchId)

        const code = await allocateWarehouseCode(tx, actor.tenantId, request)

        return {
          tenantId: actor.tenantId,
          legalEntityId: request.legalEntityId,
          branchId: request.branchId,
          code,
          canActivate
        }
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      }
    )
  }

  async create(context: RpcContext, request: CreateWarehouseRequest): Promise<WarehouseRecord> {
    if (!isCreateWarehouseRequest(request)) {
      fail('INVALID_PAYLOAD')
    }

    const actor = await authorizeWarehouseOperation(
      context,
      WAREHOUSE_PERMISSIONS.MANAGE,
      request.legalEntityId,
      request.branchId
    )

    if (request.addressLine1 !== undefined) {
      await requireSensitiveManage(context, request)
    }

    const canReadSensitive = await canViewSensitive(context, request)

    const canActivate = await registrationCanActivate(context, actor, request)

    const name = normalizeLabel(request.name)

    if (!WAREHOUSE_EDIT_VALIDATORS.name(name)) {
      fail('INVALID_PAYLOAD')
    }

    const isDefault = request.isDefault === true

    if (isDefault && !canActivate) fail('ACCESS_DENIED')

    const db = await connectDatabase()

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          await assertActiveParents(tx, actor.tenantId, request.legalEntityId, request.branchId)

          const code = await allocateWarehouseCode(tx, actor.tenantId, request)

          const created = await tx.warehouse.create({
            data: {
              tenantId: actor.tenantId,
              legalEntityId: request.legalEntityId,
              branchId: request.branchId,

              code,
              name,
              normalizedName: name.toLowerCase(),
              description: normalizeOptional(request.description ?? null),

              ...(request.addressLine1 !== undefined
                ? {
                    addressLine1: normalizeOptional(request.addressLine1)
                  }
                : {}),

              type: 'MAIN',
              status: canActivate ? 'ACTIVE' : 'DRAFT',
              isDefault,

              allowReceiving: true,
              allowShipping: true,
              allowTransfers: true,
              allowReservations: true,
              allowSalesFulfillment: true,
              allowPurchaseReceiving: true,

              requireLocationTracking: false,
              requireBinTracking: false,
              allowMixedProducts: true,
              allowMixedLots: true,
              isQuarantineWarehouse: false,
              isVirtualWarehouse: false,

              ...(canActivate ? { activatedAt: new Date() } : {}),

              createdById: actor.userId,
              updatedById: actor.userId,
              originDeviceId: actor.deviceId
            },
            select: warehouseSelect
          })

          if (isDefault) {
            await clearOtherDefaults(tx, actor, created)
          }

          await appendWarehouseAudit(tx, actor, {
            resourceType: 'WAREHOUSE',
            actionCode: 'WAREHOUSE_CREATE',
            before: null,
            after: created,
            legalEntityId: created.legalEntityId,
            branchId: created.branchId,
            changedFields: [
              'code',
              'name',
              'description',
              'type',
              'status',
              'isDefault',
              ...(canActivate ? ['activatedAt'] : []),
              ...(request.addressLine1 !== undefined ? ['addressLine1'] : [])
            ]
          })

          return toRecord(created, canReadSensitive)
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error: unknown) {
      return mapFailure(error)
    }
  }

  async update(context: RpcContext, request: UpdateWarehouseRequest): Promise<WarehouseRecord> {
    if (!isUpdateWarehouseRequest(request)) {
      fail('INVALID_PAYLOAD')
    }

    const tenantId = await requireAuthenticatedPrincipal(context)
    const db = await connectDatabase()

    const before = await db.warehouse.findFirst({
      where: { tenantId, id: request.warehouseId },
      select: warehouseSelect
    })

    if (!before) fail('INVALID_REQUEST')

    const actor = await authorizeWarehouseOperation(
      context,
      WAREHOUSE_PERMISSIONS.MANAGE,
      before.legalEntityId,
      before.branchId
    )

    if (touchesPrivate(request.changes)) {
      await requireSensitiveManage(context, before)
    }

    const canReadSensitive = await canViewSensitive(context, before)

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          const current = await getWarehouse(tx, actor.tenantId, request.warehouseId)

          if (
            current.legalEntityId !== before.legalEntityId ||
            current.branchId !== before.branchId ||
            current.version !== request.version
          )
            fail('CONFLICT')

          if (!mayEditWarehouse(current.status, current.isSystemProtected)) fail('INVALID_REQUEST')

          if (
            current.status !== 'DRAFT' &&
            Object.keys(request.changes).some((field) =>
              fixedAfterActivation.has(field as keyof WarehouseEditableFields)
            )
          )
            fail('INVALID_REQUEST')

          const merged = {
            ...current,
            ...request.changes
          }

          validateConfiguration(merged)
          validateDefault(merged)

          const { centralId } = await centralSettings(tx, current)

          if (centralId === current.id && !eligible(merged)) fail('CONFLICT')

          if (merged.isDefault && current.isDefault === false) {
            await clearOtherDefaults(tx, actor, current)
          }

          const data = editableData(request.changes)

          const changed = await tx.warehouse.updateMany({
            where: {
              ...scopeWhere(current),
              id: current.id,
              version: request.version
            },
            data: {
              ...data,
              updatedById: actor.userId,
              version: { increment: 1 },

              ...(Object.hasOwn(request.changes, 'operationalSettings')
                ? {
                    operationalSettingsVersion: {
                      increment: 1
                    }
                  }
                : {})
            }
          })

          if (changed.count !== 1) fail('CONFLICT')

          const updated = await getWarehouse(tx, actor.tenantId, current.id)

          await appendWarehouseAudit(tx, actor, {
            resourceType: 'WAREHOUSE',
            actionCode: 'WAREHOUSE_UPDATE',
            before: current,
            after: updated,
            legalEntityId: updated.legalEntityId,
            branchId: updated.branchId,
            changedFields: Object.keys(request.changes)
          })

          return toRecord(updated, canReadSensitive)
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error: unknown) {
      return mapFailure(error)
    }
  }

  async changeStatus(
    context: RpcContext,
    request: WarehouseStatusRequest
  ): Promise<WarehouseRecord> {
    if (!isWarehouseStatusRequest(request)) {
      fail('INVALID_PAYLOAD')
    }

    const tenantId = await requireAuthenticatedPrincipal(context)
    const db = await connectDatabase()

    const before = await db.warehouse.findFirst({
      where: { tenantId, id: request.warehouseId },
      select: warehouseSelect
    })

    if (!before) fail('INVALID_REQUEST')

    const actor = await authorizeWarehouseOperation(
      context,
      WAREHOUSE_PERMISSIONS.STATUS_MANAGE,
      before.legalEntityId,
      before.branchId
    )

    const canReadSensitive = await canViewSensitive(context, before)

    try {
      return await db.$transaction(
        async (tx: Tx) => {
          const current = await getWarehouse(tx, actor.tenantId, request.warehouseId)

          if (
            current.legalEntityId !== before.legalEntityId ||
            current.branchId !== before.branchId ||
            current.version !== request.version
          )
            fail('CONFLICT')

          if (
            current.isSystemProtected ||
            !canChangeWarehouseStatus(current.status, request.status)
          )
            fail('INVALID_REQUEST')

          const { centralId } = await centralSettings(tx, current)

          if (centralId === current.id && request.status !== 'ACTIVE') fail('CONFLICT')

          if (request.status === 'ACTIVE') {
            await assertActiveParents(tx, actor.tenantId, current.legalEntityId, current.branchId)

            await assertOperationalReadiness(tx, current)
          }

          if (requiresWarehouseEmptyDependencyCheck(request.status)) {
            if (request.status === 'CLOSED') {
              await assertWarehouseMayClose(tx, current)
            } else {
              await assertWarehouseMayArchive(tx, current)
            }
          }

          const now = new Date()

          const changed = await tx.warehouse.updateMany({
            where: {
              ...scopeWhere(current),
              id: current.id,
              version: current.version
            },
            data: {
              status: request.status,
              statusReasonCode: normalizeOptional(request.reasonCode ?? null),

              ...(request.status === 'ACTIVE' ? { activatedAt: now } : {}),
              ...(request.status === 'PAUSED' ? { pausedAt: now } : {}),
              ...(request.status === 'CLOSED' ? { closedAt: now } : {}),
              ...(request.status === 'ARCHIVED' ? { archivedAt: now } : {}),

              ...(['PAUSED', 'CLOSED', 'ARCHIVED'].includes(request.status)
                ? { isDefault: false }
                : {}),

              updatedById: actor.userId,
              version: { increment: 1 }
            }
          })

          if (changed.count !== 1) fail('CONFLICT')

          const updated = await getWarehouse(tx, actor.tenantId, current.id)

          await appendWarehouseAudit(tx, actor, {
            resourceType: 'WAREHOUSE',
            actionCode: 'WAREHOUSE_STATUS',
            before: current,
            after: updated,
            legalEntityId: updated.legalEntityId,
            branchId: updated.branchId,
            changedFields: [
              'status',
              'statusReasonCode',
              ...(request.status === 'ACTIVE' ? ['activatedAt'] : []),
              ...(request.status === 'PAUSED' ? ['pausedAt'] : []),
              ...(request.status === 'CLOSED' ? ['closedAt'] : []),
              ...(request.status === 'ARCHIVED' ? ['archivedAt'] : []),
              ...(current.isDefault && !updated.isDefault ? ['isDefault'] : [])
            ],
            reasonCode: request.reasonCode
          })

          return toRecord(updated, canReadSensitive)
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error: unknown) {
      return mapFailure(error)
    }
  }
}

export const warehousesService = new WarehousesService()
