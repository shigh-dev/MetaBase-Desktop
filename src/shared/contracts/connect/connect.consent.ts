// src/shared/contracts/connect/connect.consent.ts
// Versioned consent for the reviewed read-only business projection. Never expand it implicitly.
export const CONNECT_CONSENT_POLICY = 'business-read-v2:a01fbe77d4dd6db0b915432f9078fc3b73fce7542db50bcf0c2b3f96882e0cd8' as const
export function isConnectConsentPolicy(value:unknown):value is string {
  return typeof value==='string' && /^business-read-v[1-9][0-9]{0,3}:[a-f0-9]{64}$/.test(value)
}
