import {test} from 'node:test';import assert from 'node:assert/strict';import {load,id,id3,scope} from './support.mjs'
const m=await load('party-financial-account.ts')
test('statement scope, account, and pagination',()=>{const q={...scope,partyId:id,accountId:id3,page:1,pageSize:20};assert(m.isPartyStatementRequest(q));for(const x of [{page:0},{pageSize:1000},{accountId:'bad'},{tenantId:id}])assert(!m.isPartyStatementRequest({...q,...x}))})
