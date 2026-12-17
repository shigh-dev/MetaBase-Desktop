// src/main/modules/update/update.state.ts
import type { UpdateState, UpdateError } from '../../../shared/contracts/update/update'
import { errors } from '../../../shared/contracts/update/update'

export class UpdateFault extends Error {
  constructor(readonly code: UpdateError, readonly detail: string) {
    super(code)
    this.name = 'UpdateFault'
  }
}

// Expose only controlled diagnostic identifiers, never URLs, tokens or file paths.
export function safeCode(e: unknown): string {
  if (e && typeof e === 'object') {
    if ('code' in e && typeof e.code === 'string' &&
        /^[A-Z][A-Z0-9_]{1,63}$/.test(e.code)) return e.code
    if ('cause' in e && e.cause && typeof e.cause === 'object' &&
        'code' in e.cause && typeof e.cause.code === 'string' &&
        /^[A-Z][A-Z0-9_]{1,63}$/.test(e.cause.code)) return e.cause.code
  }
  const message = e instanceof Error ? e.message : ''
  return message.match(/net::(ERR_[A-Z0-9_]{1,59})/)?.[1] ?? 'UNKNOWN'
}

export function failure(e: unknown): UpdateError {
  if (e instanceof UpdateFault) return e.code
  const message = e instanceof Error ? e.message : ''
  const code = safeCode(e)
  const known = errors.find(x => x === message || x === code)
  if (known) return known
  if (/ENOSPC|EACCES|EPERM|EROFS|EDQUOT/.test(code)) return 'UPDATE_STORAGE'
  if (/checksum|signature|sha512|digest|ERR_UPDATER_INVALID/i.test(code + message))
    return 'UPDATE_INVALID'
  if (/TIMEOUT|TIMEDOUT/i.test(code + message)) return 'UPDATE_TIMEOUT'
  if (/ENOTFOUND|EAI_AGAIN|ECONN|ENET|EHOST|CERT_|ERR_CERT|ERR_SSL|ERR_NETWORK|ERR_CONNECTION|ERR_NAME_NOT_RESOLVED|ERR_PROXY|ERR_INTERNET|UND_ERR|fetch failed/i.test(code + message))
    return 'UPDATE_OFFLINE'
  if (/HTTP|status code/i.test(message) || code === 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND')
    return 'UPDATE_REMOTE'
  return 'UPDATE_INTERNAL'
}

export function diagnostic(e: unknown, stage: string): string {
  const detail = e instanceof UpdateFault ? e.detail : safeCode(e)
  return /^[A-Z0-9_-]{1,120}$/.test(detail) ? stage + '_' + detail : stage + '_UNKNOWN'
}
export function snapshot(state: UpdateState): UpdateState {
  return JSON.parse(JSON.stringify(state))
}
