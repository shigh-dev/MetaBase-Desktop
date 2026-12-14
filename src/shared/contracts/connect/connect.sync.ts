// src/shared/contracts/connect/connect.sync.ts
import type { ConnectDataset } from './connect.datasets'
import type { ConnectRow } from './connect.read'
export interface ConnectSyncStatus {state:'idle'|'syncing'|'complete';peerId:string;dataset:ConnectDataset|null;pages:number;transferredBytes:number;capturedAt:number|null}
export interface ConnectCacheInfo {capturedAt:number;receivedAt:number;expiresAt:number;datasets:ConnectDataset[]}
export interface ConnectCachePage {dataset:ConnectDataset;columns:string[];rows:ConnectRow[];nextIndex:number|null;capturedAt:number}
export const CONNECT_CACHE_MS=7*24*60*60*1000
