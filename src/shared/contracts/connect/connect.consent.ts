// src/shared/contracts/connect/connect.consent.ts
// Versioned consent for the reviewed read-only business projection. Never expand it implicitly.
export const CONNECT_CONSENT_POLICY = 'business-read-v1:391bbd0260a66ae52904e0a0e3d79a911b3339ee31f819d28edddf14f26b65fc' as const
export function isConnectConsentPolicy(value:unknown):value is string {
  return typeof value==='string' && /^business-read-v[1-9][0-9]{0,3}:[a-f0-9]{64}$/.test(value)
}
