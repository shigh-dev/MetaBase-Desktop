import type {BusinessEventManifest} from '../../platform/events/business-event-registry'
import {TRADE_RETURN_METHODS as M} from '../../../shared/contracts/trade-returns'
const manifest:BusinessEventManifest={id:'trade-returns',rules:[{method:M.POST,topics:['sales-returns','purchase-returns','inventory','accounting','payments','parties'],didCommit:r=>typeof r==='object'&&r!==null&&'journalId'in r&&typeof r.journalId==='string'}]}
export default manifest
