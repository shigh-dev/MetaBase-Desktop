import { USER_PROFILE_METHODS as METHODS, USER_PROFILE_POLICY as policy, isProfileEmpty, isProfileUpdate } from '../../../shared/contracts/user-profile/user-profile'
import { isProfileImageImport, isProfileImageRead, isProfileImageMutation } from '../../../shared/contracts/user-profile/user-profile-media'
import { defineBackendModule } from '../../platform/modules/registry'
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import { userProfileService } from './user-profile.service'
import { userProfileMediaService } from './user-profile.media.service'

export default defineBackendModule({ id:'user-profile',operations:[
  defineRpcOperation({method:METHODS.GET,access:'session',policy,validate:isProfileEmpty,handle:context=>userProfileService.get(context)}),
  defineRpcOperation({method:METHODS.UPDATE,access:'session',policy,validate:isProfileUpdate,handle:(context,payload)=>userProfileService.update(context,payload)}),
  defineRpcOperation({method:METHODS.MEDIA_IMPORT,access:'session',policy,validate:isProfileImageImport,handle:(context,payload)=>userProfileMediaService.import(context,payload)}),
  defineRpcOperation({method:METHODS.MEDIA_READ,access:'session',policy,validate:isProfileImageRead,handle:(context,payload)=>userProfileMediaService.read(context,payload)}),
  defineRpcOperation({method:METHODS.MEDIA_REMOVE,access:'session',policy,validate:isProfileImageMutation,handle:(context,payload)=>userProfileMediaService.remove(context,payload)})
] })
