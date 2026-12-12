/** Opaque artifact identifiers only: never expose file paths or arbitrary URLs. */
export interface PrintArtifactRef { readonly artifactId: string; readonly sizeBytes: number; readonly sha256: string; readonly expiresAt: string }
export type PrintSubmissionStatus = 'SUBMITTED' | 'CANCELLED' | 'FAILED' | 'UNKNOWN'
export interface PrintSubmission { readonly jobId: string; readonly status: PrintSubmissionStatus }
export interface PrintPrinter { readonly deviceName: string; readonly displayName: string; readonly isDefault: boolean }
