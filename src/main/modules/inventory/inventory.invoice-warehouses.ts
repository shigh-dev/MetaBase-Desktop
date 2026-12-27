import { RpcFault } from '../../platform/ipc/rpc-router'
export function invoiceWarehouseGroups<T extends { readonly warehouseId?: string | null }>(
  lines: readonly T[], headerWarehouseId: string | null
): Map<string,T[]> {
  const result = new Map<string,T[]>()
  for (const line of lines) {
    const warehouseId = line.warehouseId ?? headerWarehouseId
    if (!warehouseId) throw new RpcFault('INVALID_REQUEST')
    const group = result.get(warehouseId)
    if (group) group.push(line)
    else result.set(warehouseId,[line])
  }
  if (!result.size || !headerWarehouseId || !result.has(headerWarehouseId)) throw new RpcFault('INVALID_REQUEST')
  return new Map([[headerWarehouseId,result.get(headerWarehouseId)!], ...[...result].filter(([key])=>key!==headerWarehouseId)])
}
