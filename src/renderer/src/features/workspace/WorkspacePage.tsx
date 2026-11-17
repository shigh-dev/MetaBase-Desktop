// src/renderer/src/features/workspace/WorkspacePage.tsx

import WorkspaceLayout from './WorkspaceLayout'
import WorkspaceDashboard from './dashboard/WorkspaceDashboard'

export default function WorkspacePage(): React.JSX.Element {
  return (
    <WorkspaceLayout>
      {({
        auth,
        license,
        language,
        busy,
        onLock,
        onLogout
      }) => (
        <WorkspaceDashboard
          username={auth.identity.username}
          language={language}
          licenseExpiresAt={license.expiresAt}
          sessionExpiresAt={auth.session.expiresAt}
          busy={busy}
          onLock={onLock}
          onLogout={onLogout}
        />
      )}
    </WorkspaceLayout>
  )
}