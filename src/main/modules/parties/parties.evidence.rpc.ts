import {defineRpcOperation,type RpcOperation} from '../../platform/ipc/rpc-router'
import {EVIDENCE_METHODS as M,isEvidenceDocument,isEvidenceAdd,isEvidenceRead} from '../../../shared/contracts/party-evidence'
import {PARTIES_PERMISSIONS as P} from './parties.permissions'
import {partyEvidenceService as s} from './parties.evidence.service'
const operations:readonly RpcOperation[]=[
 defineRpcOperation({method:M.LIST,access:'session',policy:P.SENSITIVE_VIEW,validate:isEvidenceDocument,handle:s.list}),
 defineRpcOperation({method:M.ADD,access:'session',policy:P.SENSITIVE_MANAGE,validate:isEvidenceAdd,handle:s.add}),
 defineRpcOperation({method:M.READ,access:'session',policy:P.SENSITIVE_VIEW,validate:isEvidenceRead,handle:s.read})
]
export default operations
