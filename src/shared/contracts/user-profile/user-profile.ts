import { isAuthPasswordInput, isAuthUsername } from '../auth'

export const USER_PROFILE_POLICY = 'user-profile.self' as const
export const USER_PROFILE_METHODS = {
  GET: 'user-profile.get',
  UPDATE: 'user-profile.update',
  MEDIA_IMPORT: 'user-profile.media-import',
  MEDIA_READ: 'user-profile.media-read',
  MEDIA_REMOVE: 'user-profile.media-remove'
} as const

export interface UserProfileRecord {
  userId: string
  username: string
  email: string | null
  phoneE164: string | null
  firstName: string | null
  lastName: string | null
  displayName: string
  bio: string | null
  avatarRevision: number
  coverRevision: number
  hasAvatar: boolean
  hasCover: boolean
  userVersion: number
  profileVersion: number
  status: string
  createdAt: string
  lastLoginAt: string | null
}

export interface UserProfileUpdateRequest {
  userVersion: number
  profileVersion: number
  username: string
  email: string | null
  phoneE164: string | null
  firstName: string | null
  lastName: string | null
  displayName: string
  bio: string | null
  currentPassword: string | null
}

export const PROFILE_LIMITS = { name: 80, displayName: 120, bio: 500, email: 254 } as const
export function profileObject(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const prototype: unknown = Object.getPrototypeOf(value)
  return (prototype === Object.prototype || prototype === null) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
}
export function profileVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value < 2147483647
}
function text(value: unknown, max: number, multiline = false): value is string {
  if (typeof value !== 'string' || value.length > max || value.trim() !== value || !value) return false
  const checked = multiline ? value.replace(/\r?\n/g, '') : value
  return !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(checked)
}
function nullableText(value: unknown, max: number, multiline = false): boolean {
  return value === null || text(value, max, multiline)
}
export function isProfileEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length <= PROFILE_LIMITS.email &&
    value.length > 0 && /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(value) &&
    value.split('@')[0].length <= 64 && !value.includes('..') && !value.startsWith('.') && !value.includes('.@')
}
export function isProfileEmpty(value: unknown): value is null { return value === null }
export function isProfileUpdate(value: unknown): value is UserProfileUpdateRequest {
  if (!profileObject(value, ['userVersion','profileVersion','username','email','phoneE164','firstName','lastName','displayName','bio','currentPassword'])) return false
  return profileVersion(value.userVersion) && value.userVersion > 0 && profileVersion(value.profileVersion) &&
    isAuthUsername(value.username) && (value.email === null || isProfileEmail(value.email)) &&
    (value.phoneE164 === null || (typeof value.phoneE164 === 'string' && /^\+[1-9]\d{6,14}$/.test(value.phoneE164))) &&
    nullableText(value.firstName, PROFILE_LIMITS.name) && nullableText(value.lastName, PROFILE_LIMITS.name) &&
    text(value.displayName, PROFILE_LIMITS.displayName) && nullableText(value.bio, PROFILE_LIMITS.bio, true) &&
    (value.currentPassword === null || isAuthPasswordInput(value.currentPassword))
}
