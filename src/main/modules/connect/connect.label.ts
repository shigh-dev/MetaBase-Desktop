// src/main/modules/connect/connect.label.ts
import { getDatabasePath } from '../../database/paths'
import { openBackupDb } from '../backup/backup.sqlite'
import { isConnectLabel } from '../../../shared/contracts/connect/connect.protocol'
import type { ConnectBinding } from './connect.identity'
export function connectLabel(binding:ConnectBinding):string {
  const db=openBackupDb(getDatabasePath(),true)
  try {
    const row=db.prepare(`SELECT b.name AS branch, t.name AS tenant, d.displayName AS device FROM Device d JOIN Tenant t ON t.id=d.tenantId LEFT JOIN Branch b ON b.id=d.branchId AND b.tenantId=d.tenantId WHERE d.id=? AND d.tenantId=?`).get(binding.deviceId,binding.tenantId) as {branch?:unknown;tenant?:unknown;device?:unknown}|undefined
    for(const value of [row?.branch,row?.tenant,row?.device]) {
      if(typeof value!=='string')continue
      const label=value.trim().slice(0,96)
      if(isConnectLabel(label))return label
    }
    return 'MetaBase'
  }finally{db.close()}
}
