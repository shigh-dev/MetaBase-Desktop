import type { FeaturePermissionManifest } from '../../platform/permissions/feature-permissions.registry'
import { STUDIO_PERMISSIONS as P } from '../../../shared/contracts/design-studio/design-studio'
const manifest={
  id:'design-studio',licenseFeature:'reporting',
  definitions:[
    {code:P.ACCESS,module:'design-studio',resource:'rpc',action:'access',riskLevel:'LOW',allowedScope:'TENANT',canUseOffline:true},
    {code:P.MANAGE,module:'design-studio',resource:'templates',action:'manage',riskLevel:'HIGH',allowedScope:'BRANCH',canUseOffline:true}
  ]
} satisfies FeaturePermissionManifest & {readonly licenseFeature:'reporting'}
export default manifest
