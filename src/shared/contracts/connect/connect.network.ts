// src/shared/contracts/connect/connect.network.ts
import type { CloudError } from './connect.cloud'
export interface ConnectNetworkView {
 readonly mode:'ready'|'reconnecting'|'error'
 readonly error?:CloudError
}
