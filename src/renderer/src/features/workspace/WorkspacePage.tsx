// src/renderer/src/features/workspace/WorkspacePage.tsx

import { useLayoutEffect, useState } from 'react'
import WorkspaceLayout from './WorkspaceLayout'
import WorkspaceDashboard from './dashboard/WorkspaceDashboard'
import { ensureDashboardTranslations } from './dashboard/lib/dashboard-translations'

export default function WorkspacePage(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)
  useLayoutEffect(() => { ensureDashboardTranslations(); setReady(true) }, [])
  if (!ready) return null
  return <WorkspaceLayout>{({ auth, license, workspace, language, busy }) => {
    const branch = workspace.branches.find(item => item.id === workspace.activeBranchId && item.id === workspace.device.branchId && item.legalEntityId === workspace.device.legalEntityId)
    const sessionKey = JSON.stringify([auth.identity.tenantId, auth.identity.userId, auth.identity.deviceId, auth.session.expiresAt, workspace.permissions, workspace.moduleAccess])
    return <WorkspaceDashboard key={sessionKey} licenseExpiresAt={license.expiresAt} username={auth.identity.username} language={language} legalEntityId={branch?.legalEntityId ?? null} branchId={branch?.id ?? null} branchName={branch?.name ?? ''} sessionKey={sessionKey} enabled={!busy && auth.state === 'AUTHENTICATED'} />
  }}</WorkspaceLayout>
}
