import type { BusinessEventManifest } from '../../platform/events/business-event-registry'
import { USER_PROFILE_METHODS as METHODS } from '../../../shared/contracts/user-profile/user-profile'
function committed(result: unknown): boolean {
  return typeof result === 'object' && result !== null && 'cancelled' in result && result.cancelled === false
}
const manifest: BusinessEventManifest = {
  id: 'user-profile',
  rules: [
    { method: METHODS.UPDATE, topics: ['user-profile'], didCommit: result => typeof result === 'object' && result !== null && 'userId' in result && typeof result.userId === 'string' },
    { method: METHODS.MEDIA_IMPORT, topics: ['user-profile'], didCommit: committed },
    { method: METHODS.MEDIA_REMOVE, topics: ['user-profile'], didCommit: committed }
  ]
}
export default manifest
