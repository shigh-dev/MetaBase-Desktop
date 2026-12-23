import {isPaymentObject,isPaymentId,isPaymentScope,paymentKeys,isPaymentText,type PaymentBranchScope} from './payments/payment-common'
export const EVIDENCE_METHODS={LIST:'parties.evidence.list',ADD:'parties.evidence.add',READ:'parties.evidence.read'} as const
export const EVIDENCE_KINDS=['OPENING','PAPER_RETURN','PAPER_CORRECTION','SALES_RETURN','PURCHASE_RETURN'] as const
export type EvidenceKind=typeof EVIDENCE_KINDS[number]
export interface EvidenceDocumentRef extends PaymentBranchScope {kind:EvidenceKind;documentId:string}
export interface EvidenceAdd extends EvidenceDocumentRef {base64:string;mime:'image/jpeg'|'image/png';operationId:string;name:string}
export interface EvidenceRead extends EvidenceDocumentRef {evidenceId:string}
export interface EvidenceRecord {id:string;name:string;sha256:string;sizeBytes:number;mime:string;createdAt:string}
export const EVIDENCE_MAX_BYTES=384*1024
function base(v:Record<string,unknown>){return isPaymentScope(v)&&EVIDENCE_KINDS.some(k=>k===v.kind)&&isPaymentId(v.documentId)}
const fields=['legalEntityId','branchId','kind','documentId']
export const isEvidenceDocument=(v:unknown):v is EvidenceDocumentRef=>isPaymentObject(v)&&paymentKeys(v,fields)&&base(v)
export const isEvidenceRead=(v:unknown):v is EvidenceRead=>isPaymentObject(v)&&paymentKeys(v,[...fields,'evidenceId'])&&base(v)&&isPaymentId(v.evidenceId)
export const isEvidenceAdd=(v:unknown):v is EvidenceAdd=>isPaymentObject(v)&&paymentKeys(v,[...fields,'base64','mime','operationId','name'])&&base(v)&&isPaymentId(v.operationId)&&(v.mime==='image/jpeg'||v.mime==='image/png')&&isPaymentText(v.name,1,120)&&typeof v.base64==='string'&&v.base64.length>0&&v.base64.length<=Math.ceil(EVIDENCE_MAX_BYTES/3)*4&&v.base64.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(v.base64)
