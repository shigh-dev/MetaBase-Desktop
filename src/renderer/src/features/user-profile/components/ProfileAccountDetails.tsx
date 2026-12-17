import { useTranslation } from 'react-i18next'
import type { UserProfileRecord } from '../../../../../shared/contracts/user-profile/user-profile'
import type { WorkspaceRole } from '../../../../../shared/contracts/workspace'

export default function ProfileAccountDetails({profile,roles}: {profile: UserProfileRecord;roles: readonly WorkspaceRole[]}): React.JSX.Element {
  const {t,i18n} = useTranslation('user-profile')
  const locale = i18n.language.startsWith('fa') ? 'fa-AF' : i18n.language.startsWith('ps') ? 'ps-AF' : 'en'
  const formatter = new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'})
  function date(value: string | null): string {
    if (!value) return t('notProvided')
    const parsed = new Date(value)
    return Number.isFinite(parsed.getTime()) ? formatter.format(parsed) : t('notProvided')
  }
  const names = [...new Set(roles.map(role=>role.code === 'OWNER' ? t('owner') : role.name))]
  return <section className="mb-panel rounded-app-lg border border-line bg-surface p-4 sm:p-4">
    <h2 className="text-base font-semibold text-content">{t('account')}</h2>
    <dl className="mt-2 divide-y divide-line text-xs">
      <div className="flex flex-wrap items-baseline justify-between gap-2 py-2"><dt className="text-content-secondary">{t('role')}</dt><dd dir="auto" className="max-w-full break-words text-content">{names.join(locale === 'en' ? ', ' : '، ') || t('notProvided')}</dd></div>
      <div className="flex flex-wrap items-center justify-between gap-2 py-3"><dt className="text-content-secondary">{t('status')}</dt><dd className="flex items-center gap-2 text-content"><span aria-hidden="true" className="size-2 rounded-full bg-emerald-500"/>{profile.status === 'ACTIVE' ? t('active') : profile.status}</dd></div>
      <div className="flex flex-wrap items-baseline justify-between gap-2 py-3"><dt className="text-content-secondary">{t('createdAt')}</dt><dd className="text-content">{date(profile.createdAt)}</dd></div>
      <div className="flex flex-wrap items-baseline justify-between gap-2 pt-3"><dt className="text-content-secondary">{t('lastLogin')}</dt><dd className="text-content">{date(profile.lastLoginAt)}</dd></div>
    </dl>
  </section>
}
