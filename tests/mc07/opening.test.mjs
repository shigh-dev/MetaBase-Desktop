import {test} from 'node:test';import assert from 'node:assert/strict';import {load,id,scope} from './support.mjs'
const m=await load('party-opening.ts')
test('opening scope and bounded integer amounts',()=>{assert(m.isPartyOpeningScope(scope));assert(!m.isPartyOpeningScope({...scope,tenantId:id}));assert(m.isPartyOpeningMoney('100'));assert(!m.isPartyOpeningMoney('0'));assert(!m.isPartyOpeningMoney('9223372036854775808'))})
