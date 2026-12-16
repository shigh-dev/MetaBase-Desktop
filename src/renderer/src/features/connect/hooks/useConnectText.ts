// src/renderer/src/features/connect/hooks/useConnectText.ts
import { useTranslation } from 'react-i18next'
import en from '../../../i18n/connect/en'
import fa from '../../../i18n/connect/fa'
import ps from '../../../i18n/connect/ps'
export type ConnectText=Record<keyof typeof en,string>
export function useConnectText():{t:ConnectText;locale:'fa'|'ps'|'en'} {
 const {i18n}=useTranslation();const locale=i18n.language.startsWith('ps')?'ps':i18n.language.startsWith('en')?'en':'fa'
 return {t:locale==='ps'?ps:locale==='en'?en:fa,locale}
}

export function connectErrorText(t:ConnectText,code:string):string {
  const keys:Record<string,keyof ConnectText>={CONNECT_ID_INVALID:'errId',CONNECT_ID_COLLISION:'errCollision',CONNECT_DISCOVERY_FAILED:'errDiscovery',CONNECT_ALREADY_PAIRED:'errAlready',CONNECT_NO_ADDRESS:'errNoAddress',CONNECT_INVITE_INVALID:'errInvite',CONNECT_INVITE_EXPIRED:'errExpired',CONNECT_SELF:'errSelf',CONNECT_TIMEOUT:'errTimeout',CONNECT_UNREACHABLE:'errUnreachable',CONNECT_PORT_BUSY:'errPort',ACCESS_DENIED:'errAccess',AUTH_REQUIRED:'errAccess',CONNECT_ACCESS_DENIED:'errAccess',CONNECT_CACHE_UNAVAILABLE:'errCache',CONNECT_CLIPBOARD_FAILED:'errClipboard',BUSY:'errBusy',CONFLICT:'errConflict',INVALID_PAYLOAD:'errId',RATE_LIMITED:'errRate'}
  return Object.hasOwn(keys,code)?t[keys[code]]:code.startsWith('CONNECT_CLOUD_')&&Object.hasOwn(t,code)?t[code as keyof ConnectText]:t.failed
}

export function pairDenialText(t:ConnectText,reason:import('../../../../../shared/contracts/connect/connect.pairing').PairDenial|undefined):string {
 const keys={challenge:'pairChallengeFailed',revoked:'pairRevoked',relationship:'errAlready',busy:'errBusy',endpoint:'errInvite',rate:'errRate',expired:'errExpired'} as const
 return reason?t[keys[reason]]:t.denied
}
