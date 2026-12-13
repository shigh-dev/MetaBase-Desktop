// src/main/modules/backup/backup.permissions.ts

import type { FeaturePermissionManifest, FeaturePermissionDefinition } from '../../platform/permissions/feature-permissions.registry'
// Declares permission names only; no RPC endpoints are registered in this batch.
export const BACKUP_PERMISSIONS=Object.freeze({READ:'backup.read',CREATE:'backup.create',VERIFY:'backup.verify',CONFIGURE:'backup.configure',DELETE:'backup.delete',RESTORE:'backup.restore',KEYS:'backup.recovery.manage'})
const definitions:FeaturePermissionDefinition[]=Object.entries(BACKUP_PERMISSIONS).map(([key,code])=>({code,module:'backup',resource:key==='KEYS'?'recovery':'backup',action:key==='KEYS'?'manage':key.toLowerCase(),riskLevel:key==='READ'?'HIGH':'CRITICAL',allowedScope:'TENANT',canUseOffline:true,requiresFreshAuthentication:key!=='READ'}))
export default {id:'backup',definitions} satisfies FeaturePermissionManifest
