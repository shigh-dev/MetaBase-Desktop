// src/renderer/src/features/connect/components/ShareEditor.tsx
import { ShieldCheck } from 'lucide-react'
import { CONNECT_CONSENT_POLICY } from '../../../../../shared/contracts/connect/connect.consent'
import { CONNECT_METHODS as M } from '../../../../../shared/contracts/connect/connect.control'
import type { ConnectController } from '../hooks/useConnect'
import type { ConnectText } from '../hooks/useConnectText'
import { panelClass,primaryClass } from '../connect.ui'
export default function ShareEditor({c,t,peerId}:{c:ConnectController;t:ConnectText;peerId:string}){
  const peer=c.status?.peers.find(p=>p.peerId===peerId)
  if(!peer?.role)return null
  const policyReady=c.status?.consentPolicyReady!==false,approved=policyReady&&peer.consentPolicy===CONNECT_CONSENT_POLICY
  return <section className={`${panelClass} mb-panel mb-connect-panel`}><h2 className="flex items-center gap-2 font-medium"><ShieldCheck className="size-5"/>{approved?t.consentActive:t.shareMyRecords}</h2><p className="text-sm text-content-secondary">{!policyReady?t.CONNECT_POLICY_MISMATCH:approved?t.shareMyRecordsHint:t.approveConsent}</p>{!approved&&<button type="button" className={primaryClass} disabled={c.busy||!policyReady||!c.status?.running||!peer.requestId} onClick={()=>c.secureAction(t.approveConsent,M.SHARE,{peerId,requestId:peer.requestId,consentPolicy:CONNECT_CONSENT_POLICY})}>{t.approve}</button>}</section>
}
