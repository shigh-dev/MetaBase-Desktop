import { UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { UserProfileRecord } from '../../../../../shared/contracts/user-profile/user-profile'
import type { ProfileImageKind } from '../../../../../shared/contracts/user-profile/user-profile-media'
import { useProfileImage } from '../hooks/useProfileImage'
import ProfileMediaEditor from './ProfileMediaEditor'

interface Props {
  profile: UserProfileRecord
  identity: string
  busy: boolean
  onMedia: (kind: ProfileImageKind, operation: 'import' | 'remove') => void
}

export default function ProfileHero({ profile, identity, busy, onMedia }: Props): React.JSX.Element {
  const { t } = useTranslation('user-profile')
  const avatar = useProfileImage(identity, 'avatar', profile.avatarRevision, profile.hasAvatar)
  const cover = useProfileImage(identity, 'cover', profile.coverRevision, profile.hasCover)

  return (
    <section className="mb-panel @container w-full min-w-0 overflow-hidden rounded-app-lg border border-line bg-surface">
      {/* Match the stored cover ratio at every card width, not the window width. */}
      <div className="relative h-28 w-full border-b border-line bg-surface-secondary bg-gradient-to-br from-brand-soft to-surface-secondary has-[img]:h-auto has-[img]:aspect-[3/1] has-[img]:bg-none">
        {cover.src && (
          <img
            src={cover.src}
            alt={t('cover')}
            width={1536}
            height={512}
            decoding="async"
            draggable={false}
            className="absolute inset-0 block size-full object-contain object-center"
          />
        )}
        <div className="absolute end-2 top-2 z-20 @sm:end-3 @sm:top-3">
          <ProfileMediaEditor kind="cover" present={profile.hasCover} busy={busy} onChange={onMedia} />
        </div>
      </div>

      <div className="relative min-w-0 px-[clamp(0.75rem,3cqi,2rem)] pb-4 [--profile-avatar-size:clamp(4.75rem,18cqi,8rem)] @sm:pb-4">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          {/* Limit overlap on narrow cards; keep controls outside the image and text. */}
          <div
            className="relative z-10 flex max-w-full shrink-0 flex-col items-center gap-2"
            style={{ marginBlockStart: 'calc(-1 * min(var(--profile-avatar-size) / 2, max(0px, 100cqi / 3 - 3.75rem)))' }}
          >
            <div className="flex aspect-square w-[var(--profile-avatar-size)] max-w-full items-center justify-center overflow-hidden rounded-full border-4 border-surface bg-surface-secondary text-content-muted">
              {avatar.src ? (
                <img
                  src={avatar.src}
                  alt={t('avatar')}
                  width={512}
                  height={512}
                  decoding="async"
                  draggable={false}
                  className="block size-full rounded-full object-cover object-center"
                />
              ) : (
                <UserRound size={38} strokeWidth={1.3} aria-hidden="true" />
              )}
            </div>
            <ProfileMediaEditor kind="avatar" present={profile.hasAvatar} busy={busy} onChange={onMedia} />
          </div>

          <div className="min-w-0 flex-1 basis-40 py-2">
            <h1 dir="auto" className="text-xl font-semibold tracking-tight text-content [overflow-wrap:anywhere] @sm:text-xl">
              {profile.displayName}
            </h1>
            <p dir="ltr" className="mt-1 w-fit max-w-full text-sm text-content-muted [overflow-wrap:anywhere]">
              @{profile.username}
            </p>
          </div>
        </div>

        {profile.bio && (
          <p dir="auto" className="mt-3 whitespace-pre-wrap text-sm leading-6 text-content-secondary [overflow-wrap:anywhere]">
            {profile.bio}
          </p>
        )}
        {(cover.failed || avatar.failed) && (
          <p role="status" className="mt-3 text-xs text-content-muted [overflow-wrap:anywhere]">
            {t('imageUnavailable')}
          </p>
        )}
      </div>
    </section>
  )
}
