// src/main/modules/inventory/inventory.owner-count.service.ts
import { createHash } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'

import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'

import {
  isOwnerCountPolicyRequest,
  isOwnerCountPostRequest
} from '../../../shared/contracts/inventory-owner-count'

import type {
  OwnerCountPolicy,
  OwnerCountPolicyRequest,
  OwnerCountPostRequest
} from '../../../shared/contracts/inventory-owner-count'

import { readCountSelection } from '../../../shared/contracts/inventory-count-workflow'

import { validCountMeasurement } from '../../../shared/contracts/inventory-count-policy'

import { deriveStockBalanceKey } from '../../../shared/contracts/stock-balances'

import { isStockMovementDraft } from '../../../shared/contracts/stock-movements'

import type { StockMovementDraft } from '../../../shared/contracts/stock-movements'

import { inventoryReadTenant } from './inventory.movements.service'

import {
  authorizeInventoryOperation,
  INVENTORY_PERMISSIONS
} from './inventory.permission-definitions'

import type { AuthorizedInventoryActor } from './inventory.permission-definitions'

import { loadFrozenInventoryCountSnapshot } from './inventory.counts.snapshot'

import { countSelect, countToRecord } from './inventory.counts.data'

import { appendInventoryDocumentAudit } from './inventory.documents.audit'

import { assertCountVariancePostingEligibility } from './inventory.adjustments.eligibility'

import {
  applyInventoryMovementProjection,
  assertInventoryInt64
} from './inventory.balances.projection'

type Tx = Prisma.TransactionClient

function denied(): never {
  throw new RpcFault('ACCESS_DENIED')
}

function conflict(): never {
  throw new RpcFault('CONFLICT')
}

function invalid(): never {
  throw new RpcFault('INVALID_REQUEST')
}

async function ownerContext(context: RpcContext, countId: string) {
  const tenantId = await inventoryReadTenant(context)
  const db = await connectDatabase()

  const count = await db.stockCount.findFirst({
    where: {
      tenantId,
      id: countId
    }
  })

  if (!count) invalid()

  const actor = await authorizeInventoryOperation(
    context,
    INVENTORY_PERMISSIONS.COUNTS_MANAGE,
    count.legalEntityId,
    count.branchId
  )

  const same = (other: AuthorizedInventoryActor): void => {
    if (
      other.tenantId !== actor.tenantId ||
      other.userId !== actor.userId ||
      other.membershipId !== actor.membershipId ||
      other.sessionId !== actor.sessionId ||
      other.deviceId !== actor.deviceId
    )
      denied()
  }

  if (actor.tenantId !== tenantId) denied()

  same(
    await authorizeFeatureOperation(context, 'settings.manage', {
      scope: 'TENANT'
    })
  )

  for (const permission of [
    INVENTORY_PERMISSIONS.ADJUSTMENTS_MANAGE,
    INVENTORY_PERMISSIONS.MOVEMENTS_POST,
    INVENTORY_PERMISSIONS.APPROVAL_APPLY
  ]) {
    same(
      await authorizeInventoryOperation(context, permission, count.legalEntityId, count.branchId)
    )
  }

  return {
    db,
    count,
    actor
  }
}

async function checkOwner(tx: Tx, actor: AuthorizedInventoryActor): Promise<boolean> {
  const now = new Date()

  const member = await tx.userMembership.findFirst({
    where: {
      tenantId: actor.tenantId,
      id: actor.membershipId,
      userId: actor.userId,
      status: 'ACTIVE',
      archivedAt: null,

      OR: [
        {
          expiresAt: null
        },
        {
          expiresAt: {
            gt: now
          }
        }
      ]
    },
    select: {
      id: true
    }
  })

  if (!member) denied()

  const role = await tx.role.findFirst({
    where: {
      tenantId: actor.tenantId,
      ownerKey: actor.tenantId,
      code: 'OWNER',
      kind: 'TENANT',
      status: 'ACTIVE',
      archivedAt: null,
      isSystemProtected: true,
      isAssignable: false
    },
    select: {
      id: true
    }
  })

  if (!role) denied()

  const assignment = await tx.roleAssignment.findFirst({
    where: {
      tenantId: actor.tenantId,
      membershipId: actor.membershipId,
      roleId: role.id,
      scope: 'TENANT',
      targetKey: `TENANT:${actor.tenantId}`,
      status: 'ACTIVE',
      revokedAt: null,

      validFrom: {
        lte: now
      },

      OR: [
        {
          validUntil: null
        },
        {
          validUntil: {
            gt: now
          }
        }
      ]
    },
    select: {
      id: true
    }
  })

  if (!assignment) denied()

  const members = await tx.userMembership.findMany({
    where: {
      tenantId: actor.tenantId,
      status: {
        notIn: ['REVOKED', 'LEFT']
      }
    },
    select: {
      id: true
    },
    take: 2
  })

  return members.length === 1 && members[0].id === actor.membershipId
}

async function loadContext(
  tx: Tx,
  source: Awaited<ReturnType<typeof ownerContext>>,
  version: number
) {
  const { actor, count: prior } = source

  const count = await tx.stockCount.findFirst({
    where: {
      tenantId: actor.tenantId,
      legalEntityId: prior.legalEntityId,
      branchId: prior.branchId,
      warehouseId: prior.warehouseId,
      id: prior.id,
      version
    }
  })

  if (!count || count.type === 'OPENING' || !['IN_PROGRESS', 'POSTED'].includes(count.status))
    conflict()

  const soleOwner = await checkOwner(tx, actor)

  const settings = await tx.legalEntitySettings.findFirst({
    where: {
      tenantId: actor.tenantId,
      legalEntityId: count.legalEntityId
    },
    select: {
      id: true,
      version: true,
      requireApprovalForStockAdjustments: true
    }
  })

  if (!settings) conflict()

  return {
    count,
    settings,
    soleOwner
  }
}

type QuantityPolicy = Parameters<typeof validCountMeasurement>[1]

async function loadQuantityPolicy(
  tx: Tx,

  line: {
    tenantId: string
    productId: string
    productVariantId: string
    unitId: string
    quantityScale: number
  }
): Promise<QuantityPolicy> {
  const [product, variant, unit] = await Promise.all([
    tx.product.findFirst({
      where: {
        tenantId: line.tenantId,
        id: line.productId,
        status: 'ACTIVE',
        archivedAt: null,
        kind: 'STOCK_ITEM',
        trackInventory: true,
        trackSerialNumbers: false
      },
      select: {
        baseUnitId: true,
        allowFractionalQuantity: true
      }
    }),

    tx.productVariant.findFirst({
      where: {
        tenantId: line.tenantId,
        productId: line.productId,
        id: line.productVariantId,
        status: 'ACTIVE',
        archivedAt: null
      },
      select: {
        id: true
      }
    }),

    tx.unit.findFirst({
      where: {
        id: line.unitId,
        status: 'ACTIVE',
        archivedAt: null,

        OR: [
          {
            tenantId: null
          },
          {
            tenantId: line.tenantId
          }
        ]
      },
      select: {
        ownerKey: true,
        quantityScale: true,
        allowsFractionalQuantity: true,
        defaultQuantityStepScaled: true
      }
    })
  ])

  if (!product || !variant || !unit || product.baseUnitId !== line.unitId) invalid()

  const rows = await tx.productUnit.findMany({
    where: {
      tenantId: line.tenantId,
      productId: line.productId,
      unitId: line.unitId,
      unitOwnerKey: unit.ownerKey,
      status: 'ACTIVE',
      archivedAt: null,
      isStockUnit: true,

      OR: [
        {
          productVariantId: line.productVariantId
        },
        {
          productVariantId: null
        }
      ]
    },
    select: {
      productVariantId: true,
      quantityScale: true,
      allowFractionalQuantity: true,
      quantityStepScaled: true
    },
    take: 3
  })

  if (rows.length > 2) conflict()

  const exact = rows.filter((row) => row.productVariantId === line.productVariantId)

  const applicable = exact.length ? exact : rows.filter((row) => row.productVariantId === null)

  if (applicable.length !== 1 || applicable[0].quantityScale !== line.quantityScale) invalid()

  return {
    scale: line.quantityScale,
    unitScale: unit.quantityScale,
    fractional: product.allowFractionalQuantity && unit.allowsFractionalQuantity &&
      applicable[0].allowFractionalQuantity,
    assignmentStep: applicable[0].quantityStepScaled,
    unitStep: unit.defaultQuantityStepScaled
  }
}

export const inventoryOwnerCountService = {
  async policy(context: RpcContext, input: OwnerCountPolicyRequest): Promise<OwnerCountPolicy> {
    if (!isOwnerCountPolicyRequest(input)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const source = await ownerContext(context, input.countId)

    const { db, actor } = source

    return db.$transaction(
      async (tx) => {
        const { count, settings, soleOwner } = await loadContext(tx, source, input.version)

        let requireApproval = settings.requireApprovalForStockAdjustments

        let settingsVersion = settings.version

        if (input.action === 'SET') {
          if (input.settingsVersion !== settings.version) conflict()

          if (!input.requireApproval && !soleOwner) denied()

          if (input.requireApproval !== requireApproval) {
            const changed = await tx.legalEntitySettings.updateMany({
              where: {
                id: settings.id,
                tenantId: actor.tenantId,
                legalEntityId: count.legalEntityId,
                version: settings.version
              },
              data: {
                requireApprovalForStockAdjustments: input.requireApproval,

                version: {
                  increment: 1
                },

                inventorySettingsVersion: {
                  increment: 1
                }
              }
            })

            if (changed.count !== 1) conflict()

            await appendInventoryDocumentAudit(tx, actor, {
              legalEntityId: count.legalEntityId,
              branchId: count.branchId,

              actionCode: 'COUNT_OWNER_POLICY_CHANGE',
              resourceType: 'LEGAL_ENTITY_SETTINGS',

              before: {
                id: settings.id,
                version: settings.version,
                status: requireApproval ? 'REQUIRED' : 'OWNER_ALLOWED'
              },

              after: {
                id: settings.id,
                version: settings.version + 1,
                status: input.requireApproval ? 'REQUIRED' : 'OWNER_ALLOWED'
              },

              fields: ['requireApprovalForStockAdjustments', 'inventorySettingsVersion']
            })

            requireApproval = input.requireApproval

            settingsVersion++
          }
        }

        return {
          countId: count.id,
          countVersion: count.version,

          tenantId: actor.tenantId,
          legalEntityId: count.legalEntityId,

          settingsVersion,
          requireApproval,
          soleOwner
        }
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      }
    )
  },

  async post(context: RpcContext, input: OwnerCountPostRequest) {
    if (!isOwnerCountPostRequest(input)) {
      throw new RpcFault('INVALID_PAYLOAD')
    }

    const source = await ownerContext(context, input.countId)

    const { db, actor } = source

    try {
      return await db.$transaction(
        async (tx) => {
          const { count, settings, soleOwner } = await loadContext(tx, source, input.version)

          if (!soleOwner || settings.requireApprovalForStockAdjustments) denied()

          if (
            count.status !== 'IN_PROGRESS' ||
            !count.requiresApproval ||
            count.approvalReference !== null ||
            input.settingsVersion !== settings.version ||
            count.isBlindCount ||
            !count.freezeExpectedBalance ||
            count.createdById !== actor.userId ||
            count.startedById !== actor.userId ||
            count.submittedById !== null ||
            count.approvedById !== null ||
            count.postedById !== null ||
            (count.assignedToUserId !== null && count.assignedToUserId !== actor.userId)
          )
            conflict()

          const scope = {
            tenantId: actor.tenantId,
            legalEntityId: count.legalEntityId,
            branchId: count.branchId,
            warehouseId: count.warehouseId
          }

          const [entity, branch, warehouse] = await Promise.all([
            tx.legalEntity.findFirst({
              where: {
                tenantId: scope.tenantId,
                id: scope.legalEntityId,
                status: 'ACTIVE',
                archivedAt: null
              },
              select: {
                id: true
              }
            }),

            tx.branch.findFirst({
              where: {
                tenantId: scope.tenantId,
                legalEntityId: scope.legalEntityId,
                id: scope.branchId,
                status: 'ACTIVE',
                archivedAt: null
              },
              select: {
                id: true
              }
            }),

            tx.warehouse.findFirst({
              where: {
                tenantId: scope.tenantId,
                legalEntityId: scope.legalEntityId,
                branchId: scope.branchId,
                id: scope.warehouseId,
                status: 'ACTIVE',
                archivedAt: null,
                isQuarantineWarehouse: false
              },
              select: {
                id: true
              }
            })
          ])

          if (!entity || !branch || !warehouse) invalid()

          const marker = count.sourceMovementWatermark

          const selected = marker?.startsWith('selected:v2:') ? readCountSelection(marker) : null

          if (
            !marker ||
            (!selected && !/^v1:[0-9]+:[0-9a-f]{64}$/.test(marker)) ||
            !count.sourceLedgerHash
          )
            conflict()

          const snapshot = await loadFrozenInventoryCountSnapshot(tx, count, selected ?? undefined)

          if (
            snapshot.watermark !== marker ||
            snapshot.hash !== count.sourceLedgerHash ||
            snapshot.rows.length !== count.expectedLineCount ||
            count.expectedLineCount < 1 ||
            count.countedLineCount !== count.expectedLineCount
          )
            conflict()

          const lines = await tx.stockCountLine.findMany({
            where: {
              ...scope,
              stockCountId: count.id
            },
            orderBy: [
              {
                lineNumber: 'asc'
              },
              {
                id: 'asc'
              }
            ],
            take: 201
          })

          if (lines.length !== snapshot.rows.length || lines.length > 200) conflict()

          if (
            await tx.stockAdjustment.findFirst({
              where: { ...scope, stockCountId: count.id },
              select: { id: true }
            }) ||
            await tx.stockMovement.findFirst({
              where: { ...scope, stockCountId: count.id },
              select: { id: true }
            })
          )
            conflict()

          const balances = new Map(snapshot.rows.map((row) => [row.balanceKey, row]))

          const seen = new Set<string>()

          const entries: {
            line: (typeof lines)[number]
            delta: bigint
          }[] = []

          const quantityPolicies = new Map<string, QuantityPolicy>()

          for (const line of lines) {
            const key = deriveStockBalanceKey(line)

            const balance = balances.get(key)

            if (
              !balance ||
              seen.has(key) ||
              line.lineKey !== `BAL-${createHash('sha256').update(key).digest('hex')}` ||
              line.serialNumberId !== null ||
              line.quantityScale !== balance.quantityScale ||
              line.baseQuantityScale !== balance.quantityScale ||
              line.expectedQuantityScaled !== balance.onHandQuantityScaled ||
              line.expectedBaseQuantityScaled !== balance.onHandQuantityScaled ||
              line.countedQuantityScaled === null ||
              line.countedBaseQuantityScaled !== line.countedQuantityScaled ||
              line.countedById !== actor.userId ||
              line.countAttemptNumber < 1 ||
              line.reviewedById !== null ||
              line.approvedById !== null
            )
              conflict()

            const delta = assertInventoryInt64(
              line.countedQuantityScaled - balance.onHandQuantityScaled
            )

            if (
              line.varianceQuantityScaled !== delta ||
              line.varianceBaseQuantityScaled !== delta ||
              line.status !== (delta === 0n ? 'COUNTED' : 'REVIEW_REQUIRED') ||
              line.requiresReview !== (delta !== 0n)
            )
              conflict()

            const policyKey = JSON.stringify([line.tenantId, line.productId,
              line.productVariantId, line.unitId, line.quantityScale])
            let policy = quantityPolicies.get(policyKey)
            if (!policy) {
              policy = await loadQuantityPolicy(tx, line)
              quantityPolicies.set(policyKey, policy)
            }
            if (!validCountMeasurement(line.countedQuantityScaled, policy)) invalid()

            if (delta !== 0n) {
              await assertCountVariancePostingEligibility(tx, line, delta)
            }

            seen.add(key)

            entries.push({
              line,
              delta
            })
          }

          const changes = entries.filter((row) => row.delta !== 0n)

          if (changes.length !== count.varianceLineCount) conflict()

          const now = new Date()
          const reason = input.reason.trim()

          const adjustment = changes.length
            ? await tx.stockAdjustment.create({
                data: {
                  ...scope,

                  storageLocationId: count.storageLocationId,

                  stockCountId: count.id,

                  adjustmentCode: `COUNT-${count.id}`,

                  reason: 'COUNT_VARIANCE',
                  description: reason,

                  status: 'POSTED',
                  requiresApproval: false,

                  expectedMovementCount: changes.length,

                  postedMovementCount: changes.length,

                  sourceDocumentType: 'STOCK_COUNT',
                  sourceDocumentId: count.id,

                  sourceEventId: `stock-count:${count.id}:variance`,

                  idempotencyKey: `stock-count:${count.id}:variance`,

                  requestedById: actor.userId,
                  requestedAt: now,

                  postedById: actor.userId,
                  postedAt: now,
                  effectiveAt: now,

                  createdById: actor.userId,
                  originDeviceId: actor.deviceId
                },
                select: {
                  id: true,
                  status: true,
                  version: true
                }
              })
            : null

          for (const { line, delta } of changes) {
            if (!adjustment) conflict()

            const dimension = {
              ...scope,

              storageLocationId: line.storageLocationId,

              storageBinId: line.storageBinId,

              productId: line.productId,
              productVariantId: line.productVariantId,
              unitId: line.unitId,

              lotId: line.lotId,
              serialNumberId: null,

              quantityScale: line.quantityScale,

              baseQuantityScale: line.baseQuantityScale
            }

            const draft: StockMovementDraft = {
              ...dimension,

              movementType: delta > 0n ? 'COUNT_GAIN' : 'COUNT_LOSS',

              sourceType: 'STOCK_COUNT',

              sourceEventId: `count:${count.id}:owner:${count.version}`,

              sourceDocumentId: count.id,
              sourceLineKey: line.lineKey,
              movementIndex: 0,

              sourceAggregateVersion: count.version,

              quantityDeltaScaled: delta.toString(),

              baseQuantityDeltaScaled: delta.toString(),

              conversionNumerator: '1',
              conversionDenominator: '1',

              occurredAt: now.toISOString(),
              effectiveAt: now.toISOString(),

              reasonCode: 'COUNT_VARIANCE',
              description: reason
            }

            if (!isStockMovementDraft(draft)) conflict()

            const movement = await tx.stockMovement.create({
              data: {
                ...dimension,

                movementType: draft.movementType,
                sourceType: 'STOCK_COUNT',

                sourceEventId: draft.sourceEventId,

                sourceDocumentId: count.id,
                sourceLineKey: line.lineKey,
                movementIndex: 0,

                sourceAggregateVersion: count.version,

                sourceDocumentNumber: count.countCode,

                stockCountId: count.id,
                stockAdjustmentId: adjustment.id,

                quantityDeltaScaled: delta,
                baseQuantityDeltaScaled: delta,

                conversionNumerator: 1n,
                conversionDenominator: 1n,

                occurredAt: now,
                effectiveAt: now,

                reasonCode: 'COUNT_VARIANCE',
                description: reason,

                actorUserId: actor.userId,
                originDeviceId: actor.deviceId,
                originBranchId: count.branchId
              },
              select: {
                id: true,
                eventId: true,
                postedAt: true
              }
            })

            await applyInventoryMovementProjection(tx, draft, movement)
          }

          if (adjustment) {
            await appendInventoryDocumentAudit(tx, actor, {
              legalEntityId: count.legalEntityId,
              branchId: count.branchId,

              actionCode: 'COUNT_OWNER_ADJUSTMENT_POST',
              resourceType: 'STOCK_ADJUSTMENT',

              before: null,
              after: adjustment,

              fields: ['status', 'requiresApproval', 'postedMovementCount', 'description']
            })
          }

          for (const { line, delta } of entries) {
            const updated = await tx.stockCountLine.updateMany({
              where: {
                ...scope,

                id: line.id,
                stockCountId: count.id,
                version: line.version,
                status: line.status
              },
              data: {
                status: 'POSTED',
                requiresReview: false,

                ...(delta !== 0n
                  ? {
                      reasonCode: 'COUNT_VARIANCE',
                      varianceReasonCode: 'COUNT_VARIANCE'
                    }
                  : {}),

                postedAt: now,

                version: {
                  increment: 1
                },

                updatedById: actor.userId
              }
            })

            if (updated.count !== 1) conflict()

            await appendInventoryDocumentAudit(tx, actor, {
              legalEntityId: count.legalEntityId,
              branchId: count.branchId,

              actionCode: 'COUNT_OWNER_LINE_POST',
              resourceType: 'STOCK_COUNT_LINE',

              before: line,

              after: {
                id: line.id,
                status: 'POSTED',
                version: line.version + 1
              },

              fields: ['status', 'requiresReview', 'postedAt']
            })
          }

          const updated = await tx.stockCount.updateMany({
            where: {
              ...scope,
              id: count.id,
              version: count.version,
              status: 'IN_PROGRESS',
              requiresApproval: true
            },
            data: {
              status: 'POSTED',
              requiresApproval: false,

              postedAt: now,
              completedAt: now,
              postedById: actor.userId,

              version: {
                increment: 1
              },

              updatedById: actor.userId
            }
          })

          if (updated.count !== 1) conflict()

          const result = await tx.stockCount.findFirst({
            where: {
              ...scope,
              id: count.id
            },
            select: countSelect
          })

          if (!result) conflict()

          await appendInventoryDocumentAudit(tx, actor, {
            legalEntityId: count.legalEntityId,
            branchId: count.branchId,

            actionCode: 'COUNT_OWNER_POST',
            resourceType: 'STOCK_COUNT',

            before: count,
            after: result,

            fields: ['status', 'requiresApproval', 'postedAt', 'completedAt']
          })

          return countToRecord(result)
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        }
      )
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        ['P2002', 'P2034'].includes(error.code)
      )
        conflict()

      throw error
    }
  }
}
