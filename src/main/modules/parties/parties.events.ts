// src/main/modules/parties/parties.events.ts

import type { BusinessEventManifest } from '../../platform/events/business-event-registry'
import { PARTY_OPENING_METHODS } from '../../../shared/contracts/party-opening'
import { PARTIES_METHODS } from '../../../shared/contracts/parties'
import { PARTY_ACCOUNT_METHODS } from '../../../shared/contracts/party-accounts'
import { PARTY_CREDIT_TERM_METHODS } from '../../../shared/contracts/party-credit-terms'
import { PARTY_LIFECYCLE_METHODS } from '../../../shared/contracts/party-lifecycle'
import { PARTY_ROLE_METHODS } from '../../../shared/contracts/party-roles'
import { PARTY_CONTACT_METHODS } from '../../../shared/contracts/party-contacts'
import { PARTY_ADDRESS_METHODS } from '../../../shared/contracts/party-addresses'
import { PARTY_RELATIONSHIP_METHODS } from '../../../shared/contracts/party-relationships'
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function record(value: unknown, idKey = 'id', status?: string): boolean {
  return object(value) && typeof value[idKey] === 'string' &&
    (value[idKey] as string).length > 0 && typeof value.version === 'number' &&
    Number.isSafeInteger(value.version) && value.version > 0 &&
    typeof value.status === 'string' && value.status.length > 0 &&
    (status === undefined || value.status === status)
}

const manifest: BusinessEventManifest = {
  id: 'parties',
  rules: [
    { method: PARTY_OPENING_METHODS.POST, topics: ['parties','accounting','payments'], didCommit: result => record(result) },
    { method: PARTY_OPENING_METHODS.REVERSE, topics: ['parties','accounting','payments'], didCommit: result => record(result) },
    { method: PARTIES_METHODS.CREATE,
      topics: ['parties','accounting','payments'],
      didCommit: (result) => record(result) },
    { method: PARTIES_METHODS.UPDATE,
      topics: ['parties'],
      didCommit: (result) => record(result) },
    { method: PARTIES_METHODS.STATUS,
      topics: ['parties'],
      didCommit: (result) => record(result) },
    { method: PARTY_CONTACT_METHODS.CREATE,
      topics: ['parties'],
      didCommit: (result) => record(result) },
    { method: PARTY_CONTACT_METHODS.UPDATE,
      topics: ['parties'],
      didCommit: (result) => record(result) },
    { method: PARTY_CONTACT_METHODS.STATUS,
      topics: ['parties'],
      didCommit: (result) => record(result) },
    { method: PARTY_ADDRESS_METHODS.CREATE,
      topics: ['parties'],
      didCommit: (result) => record(result) },
    { method: PARTY_ADDRESS_METHODS.UPDATE,
      topics: ['parties'],
      didCommit: (result) => record(result) },
    { method: PARTY_ADDRESS_METHODS.STATUS,
      topics: ['parties'],
      didCommit: (result) => record(result) },
    { method: PARTY_RELATIONSHIP_METHODS.CREATE,
      topics: ['parties'],
      didCommit: (result) => record(result) },
    { method: PARTY_RELATIONSHIP_METHODS.UPDATE,
      topics: ['parties'],
      didCommit: (result) => record(result) },
    { method: PARTY_RELATIONSHIP_METHODS.STATUS,
      topics: ['parties'],
      didCommit: (result) => record(result) },
    { method: PARTY_ROLE_METHODS.CREATE,
      topics: ['parties'],
      didCommit: (result) => record(result) },
    { method: PARTY_ROLE_METHODS.UPDATE,
      topics: ['parties'],
      didCommit: (result) => record(result) },
    { method: PARTY_ROLE_METHODS.STATUS,
      topics: ['parties'],
      didCommit: (result) => record(result) },
    { method: PARTY_LIFECYCLE_METHODS.VERIFICATION,
      topics: ['parties'],
      didCommit: (result) => record(result, 'partyId') },
    { method: PARTY_LIFECYCLE_METHODS.ARCHIVE,
      topics: ['parties'],
      didCommit: (result) => record(result, 'partyId') },
    { method: PARTY_LIFECYCLE_METHODS.DELETE,
      topics: ['parties', 'accounting'],
      didCommit: (result) => record(result, 'partyId', 'DELETED') },
    { method: PARTY_LIFECYCLE_METHODS.MERGE,
      topics: ['parties'],
      didCommit: (result) => record(result, 'partyId') },
    { method: PARTY_ACCOUNT_METHODS.CREATE,
      topics: ['parties', 'accounting'],
      didCommit: (result) => record(result) },
    { method: PARTY_ACCOUNT_METHODS.UPDATE,
      topics: ['parties', 'accounting'],
      didCommit: (result) => record(result) },
    { method: PARTY_ACCOUNT_METHODS.STATUS,
      topics: ['parties', 'accounting'],
      didCommit: (result) => record(result) },
    { method: PARTY_CREDIT_TERM_METHODS.CREATE,
      topics: ['parties', 'accounting'],
      didCommit: (result) => record(result) },
    { method: PARTY_CREDIT_TERM_METHODS.UPDATE,
      topics: ['parties', 'accounting'],
      didCommit: (result) => record(result) },
    { method: PARTY_CREDIT_TERM_METHODS.STATUS,
      topics: ['parties', 'accounting'],
      didCommit: (result) => record(result) },
  ]
}

export default manifest
