// src/main/modules/password-recovery/password-recovery.totp.ts

import { generateSecret, generateURI, verify } from 'otplib'
import * as QRCode from 'qrcode'
import { RECOVERY_LIMITS, isRecoveryCode } from '../../../shared/contracts/password-recovery'
import type { RecoveryQr } from '../../../shared/contracts/password-recovery'

const options = { algorithm: 'sha1', digits: 6, period: RECOVERY_LIMITS.periodSeconds } as const

export function createRecoveryEnrollment(): { secret: string; qr: RecoveryQr } {
  const secret = generateSecret({ length: 20 })
  const uri = generateURI({ ...options, secret, issuer: 'MetaBase', label: 'Owner' })
  const symbol = QRCode.create(uri, { errorCorrectionLevel: 'H' })
  return {
    secret,
    qr: {
      size: symbol.modules.size,
      cells: Array.from(symbol.modules.data, bit => bit ? '1' : '0').join('')
    }
  }
}

// Return the actual matched TOTP time step, not the time of submission.
// Both persistent and transactional callers enforce a strictly increasing step.
export async function verifyRecoveryCode(
  secret: string,
  code: string,
  nowMs: number,
  afterStep: number | null
): Promise<number | null> {
  if (!isRecoveryCode(code) || !Number.isSafeInteger(nowMs) || nowMs < 0) return null
  const result = await verify({
    ...options,
    secret,
    token: code,
    epoch: Math.floor(nowMs / 1000),
    epochTolerance: RECOVERY_LIMITS.periodSeconds,
    ...(afterStep === null ? {} : { afterTimeStep: afterStep })
  })
  if (!result.valid || !('timeStep' in result) ||
      typeof result.timeStep !== 'number' || !Number.isSafeInteger(result.timeStep) ||
      (afterStep !== null && result.timeStep <= afterStep)) return null
  return result.timeStep
}
