import { connectDatabase } from '../../database/client'
import { authSessionService } from '../auth/auth.session'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isWarehouseIntegrityRequest } from '../../../shared/contracts/warehouse-integrity'
import type {
  WarehouseIntegrityRequest,
  WarehouseIntegrityResult,
  WarehouseIntegrityCode,
  WarehouseIntegrityIssue
} from '../../../shared/contracts/warehouse-integrity'
import { authorizeWarehouseOperation, WAREHOUSE_PERMISSIONS } from './warehouses.permission-definitions'
import { makeLocationPath } from './warehouses.locations.data'

const MAX_SCAN = 1_000
const MAX_ISSUES = 50

async function requireTenant(context: RpcContext): Promise<string> {
  if (context.principal.kind !== 'session') throw new RpcFault('ACCESS_DENIED')
  const principal = context.principal
  const session = await authSessionService.requireAuthenticated(context.senderId)
  if (session.userId !== principal.userId || session.tenantId !== principal.tenantId ||
      session.deviceId !== principal.deviceId || session.sessionId !== principal.sessionId) {
    throw new RpcFault('ACCESS_DENIED')
  }
  return principal.tenantId
}

export class WarehouseIntegrityService {
  async check(
    context: RpcContext, request: WarehouseIntegrityRequest
  ): Promise<WarehouseIntegrityResult> {
    if (!isWarehouseIntegrityRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
    const tenantId = await requireTenant(context)
    const db = await connectDatabase()
    const parent = await db.warehouse.findFirst({
      where: { tenantId, id: request.warehouseId },
      select: { id: true, tenantId: true, legalEntityId: true, branchId: true }
    })
    if (!parent) throw new RpcFault('INVALID_REQUEST')
    await authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.VIEW,
      parent.legalEntityId, parent.branchId)
    await authorizeWarehouseOperation(context, WAREHOUSE_PERMISSIONS.STATUS_MANAGE,
      parent.legalEntityId, parent.branchId)

    const scope = {
      tenantId: parent.tenantId, legalEntityId: parent.legalEntityId,
      branchId: parent.branchId, warehouseId: parent.id
    }
    const [locationCount, binCount, locations, bins] = await Promise.all([
      db.storageLocation.count({ where: scope }),
      db.storageBin.count({ where: scope }),
      db.storageLocation.findMany({
        where: scope,
        select: {
          id: true, status: true, isDefault: true, hasBins: true,
          isQuarantineLocation: true, floorCode: true, zoneCode: true,
          aisleCode: true, rackCode: true, sectionCode: true, locationPath: true
        },
        orderBy: { id: 'asc' }, take: MAX_SCAN + 1
      }),
      db.storageBin.findMany({
        where: scope,
        select: {
          id: true, storageLocationId: true, status: true,
          isDefault: true, isQuarantineBin: true,
          minimumTemperatureMilliCelsius: true, maximumTemperatureMilliCelsius: true
        },
        orderBy: { id: 'asc' }, take: MAX_SCAN + 1
      })
    ])
    const complete = locationCount <= MAX_SCAN && binCount <= MAX_SCAN
    const scannedLocations = locations.slice(0, MAX_SCAN)
    const scannedBins = bins.slice(0, MAX_SCAN)
    const issues: WarehouseIntegrityIssue[] = []
    let issuesTruncated = false
    const report = (code: WarehouseIntegrityCode,
      resourceType: WarehouseIntegrityIssue['resourceType'], resourceId: string): void => {
      if (issues.length < MAX_ISSUES) issues.push({ code, resourceType, resourceId })
      else issuesTruncated = true
    }

    if (!complete) report('INCOMPLETE_SCAN', 'WAREHOUSE', parent.id)
    const defaultLocations = scannedLocations.filter((row: { isDefault: boolean }) => row.isDefault)
    if (defaultLocations.length > 1) {
      report('MULTIPLE_DEFAULT_LOCATIONS', 'WAREHOUSE', parent.id)
    }
    const binStats = new Map<string, { count: number; defaultCount: number; activeCount: number }>()
    for (const bin of scannedBins) {
      const stats = binStats.get(bin.storageLocationId) ??
        { count: 0, defaultCount: 0, activeCount: 0 }
      stats.count++
      if (bin.isDefault) stats.defaultCount++
      if (bin.status === 'ACTIVE') stats.activeCount++
      binStats.set(bin.storageLocationId, stats)
      if (bin.isDefault && bin.status !== 'ACTIVE') {
        report('NONACTIVE_DEFAULT_BIN', 'STORAGE_BIN', bin.id)
      }
      if (bin.isDefault && bin.isQuarantineBin) {
        report('QUARANTINE_DEFAULT_BIN', 'STORAGE_BIN', bin.id)
      }
      if (bin.minimumTemperatureMilliCelsius !== null &&
          bin.maximumTemperatureMilliCelsius !== null &&
          bin.minimumTemperatureMilliCelsius > bin.maximumTemperatureMilliCelsius) {
        report('BIN_TEMPERATURE_RANGE_INVALID', 'STORAGE_BIN', bin.id)
      }
    }
    for (const [locationId, stats] of binStats) {
      if (stats.defaultCount > 1) {
        report('MULTIPLE_DEFAULT_BINS', 'STORAGE_LOCATION', locationId)
      }
    }
    for (const location of scannedLocations) {
      if (location.isDefault && location.status !== 'ACTIVE') {
        report('NONACTIVE_DEFAULT_LOCATION', 'STORAGE_LOCATION', location.id)
      }
      if (location.isDefault && location.isQuarantineLocation) {
        report('QUARANTINE_DEFAULT_LOCATION', 'STORAGE_LOCATION', location.id)
      }
      if (makeLocationPath(location) !== location.locationPath) {
        report('LOCATION_PATH_MISMATCH', 'STORAGE_LOCATION', location.id)
      }
      const stats = binStats.get(location.id)
      if (complete && location.hasBins !== ((stats?.count ?? 0) > 0)) {
        report('LOCATION_HAS_BINS_MISMATCH', 'STORAGE_LOCATION', location.id)
      }
      if (location.status === 'INACTIVE' && (stats?.activeCount ?? 0) > 0) {
        report('INACTIVE_LOCATION_WITH_ACTIVE_BIN', 'STORAGE_LOCATION', location.id)
      }
    }
    return {
      warehouseId: parent.id, tenantId: parent.tenantId,
      legalEntityId: parent.legalEntityId, branchId: parent.branchId,
      scanStatus: complete ? 'COMPLETE' : 'INCOMPLETE',
      locationCount, binCount, issues, issuesTruncated,
      auditChainStatus: 'NOT_EXPOSED', inspectedAt: new Date().toISOString()
    }
  }
}

export const warehouseIntegrityService = new WarehouseIntegrityService()
