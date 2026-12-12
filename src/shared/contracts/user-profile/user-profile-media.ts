import { profileObject, profileVersion } from './user-profile'

export type ProfileImageKind = 'avatar' | 'cover'
export type ProfileImageLanguage = 'fa' | 'ps' | 'en'
export interface ProfileImageMutation { kind: ProfileImageKind; profileVersion: number }
export interface ProfileImageImport extends ProfileImageMutation { language: ProfileImageLanguage }
export interface ProfileImageRead { kind: ProfileImageKind; revision: number; thumbnail: boolean }
export interface ProfileImageResult { revision: number; dataUrl: string | null }
export interface ProfileImageMutationResult { cancelled: boolean }
export const PROFILE_IMAGE_LIMITS = {
  inputBytes: 6 * 1024 * 1024,
  maxPixels: 12_000_000,
  avatarBytes: 80 * 1024,
  coverBytes: 120 * 1024,
  thumbnailBytes: 12 * 1024
} as const
function kind(value: unknown): value is ProfileImageKind { return value === 'avatar' || value === 'cover' }
export function isProfileImageMutation(value: unknown): value is ProfileImageMutation {
  return profileObject(value, ['kind','profileVersion']) && kind(value.kind) && profileVersion(value.profileVersion)
}
export function isProfileImageImport(value: unknown): value is ProfileImageImport {
  return profileObject(value, ['kind','profileVersion','language']) && kind(value.kind) && profileVersion(value.profileVersion) &&
    (value.language === 'fa' || value.language === 'ps' || value.language === 'en')
}
export function isProfileImageRead(value: unknown): value is ProfileImageRead {
  return profileObject(value, ['kind','revision','thumbnail']) && kind(value.kind) && profileVersion(value.revision) &&
    typeof value.thumbnail === 'boolean' && (value.kind === 'avatar' || !value.thumbnail)
}
