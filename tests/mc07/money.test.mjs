import {test} from 'node:test';import assert from 'node:assert/strict';import {load} from './support.mjs'
const m=await load('money-input.ts'),a=await load('party-accounts.ts')
test('exact localized digits and minor units',()=>{assert.equal(m.parseLocalizedMoney('۱۲۳.۴۵',2),'12345');assert.equal(m.formatExactMoney('12345',2),'123.45');assert.equal(m.parseLocalizedMoney('1.001',2),null)})
test('account directions',()=>{assert.equal(a.partyAccountNormalMinor('RECEIVABLE',100n,30n),70n);assert.equal(a.partyAccountNormalMinor('PAYABLE',100n,30n),-70n)})
