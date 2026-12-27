import {test} from 'node:test';import assert from 'node:assert/strict';import {load,id3,scope} from './support.mjs'
const m=await load('printing/printing.ts'),d=await load('printing/printing-document.ts')
test('single trusted print source and exact formatting',()=>{const q={...scope,documentType:'trade-returns.paper',documentId:id3};assert(m.isPrintSource(q));assert(!m.isPrintSource({...q,filters:{page:'1'}}));assert(!m.isPrintSource({...q,documentType:'../x'}));assert.equal(d.formatPrintScaled('-1234567890123456789',2),'-12345678901234567.89');assert.throws(()=>d.formatPrintScaled('1.25',2))})

test('published revision selection is bounded; prior requests remain compatible',()=>{
 const t={locale:'fa',direction:'rtl',paper:'A4',orientation:'portrait',monochrome:false,pageNumbers:true},source={...scope,documentType:'sales.invoice',documentId:id3}
 assert(m.isPrintPreviewRequest({source,settings:t}))
 assert(m.isPrintPreviewRequest({source,settings:t,template:{id:id3,revision:2}}))
 assert(m.isPrintPreviewRequest({source,settings:t,template:{id:'professional-report',revision:1}}))
 assert(!m.isPrintPreviewRequest({source,settings:t,template:{id:id3,revision:-1}}))
 assert(!m.isPrintPreviewRequest({source,settings:t,template:{id:id3,revision:2,html:'<script>x</script>'}}))
})
