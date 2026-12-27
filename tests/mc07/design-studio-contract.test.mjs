import {test} from 'node:test'
import assert from 'node:assert/strict'
import {load,id3,scope} from './support.mjs'
const d=await load('design-studio/design-document.ts')
const v=await load('design-studio/design-validation.ts')
const m=await load('design-studio/design-studio.ts')
const defaults=await load('design-studio/design-defaults.ts')
const p=await load('printing/printing.ts')
const c=await load('design-studio/design-catalog.ts')
const fresh=()=>defaults.defaultStudioLayout()
test('all supported paper sizes and locales have valid bounded defaults',()=>{
 for(const locale of ['fa','ps','en'])for(const paper of Object.keys(d.STUDIO_PAPERS)){
  const layout=defaults.defaultStudioLayout(locale,paper)
  assert(v.isStudioProject({layout,assets:[]}),locale+' '+paper)
  assert.equal(layout.settings.direction,locale==='en'?'ltr':'rtl')
 }
 assert.equal(new Set(c.STUDIO_CATALOG.map(x=>x.type)).size,c.STUDIO_CATALOG.length)
})
test('only narrowly typed properties, unique IDs and in-bounds positions',()=>{
 const mutations=[
  x=>x.sections[0].nodes[0].style.background='url(https://example.test/a)',
  x=>x.sections[0].nodes[0].rect.width=999,
  x=>x.sections[0].nodes[1].id=x.sections[0].nodes[0].id,
  x=>x.sections[0].nodes[0].script='alert(1)',
  x=>x.sections[0].nodes[0].style.opacity=NaN,
  x=>x.sections[0].nodes[1].style.opacity=0,
  x=>x.settings.paper='58mm',
  x=>x.sections[0].nodes[0].style.font='evil;{}'
 ]
 for(const mutate of mutations){const x=fresh();mutate(x);assert(!v.isStudioLayout(x),mutate.toString())}
 assert(!v.isStudioLayout(Object.assign(Object.create({custom:true}),fresh())))
})
test('image references cannot use URLs or missing assets',()=>{
 const layout=fresh()
 layout.sections[0].nodes[0].assetId='asset1'
 assert(v.isStudioLayout(layout))
 assert(!v.isStudioProject({layout,assets:[]}))
 const dataUrl='data:image/png;base64,iVBORw0KGgo='
 const asset={id:'asset1',mime:'image/png',width:1,height:1,chars:dataUrl.length,dataUrl}
 assert(v.isStudioProject({layout,assets:[asset]}))
 assert(!v.isStudioProject({layout,assets:[asset,asset]}))
 assert(!v.isStudioAsset({...asset,width:8000,height:8000}))
 assert(!v.isStudioAsset({...asset,dataUrl:'https://example.com/x'}))
})
test('preview scopes and published revision are explicit',()=>{
 const source={...scope,documentType:'sales.invoice',documentId:id3}
 const layout=fresh()
 const req={...scope,documentType:'sales.invoice',layout,assetHandles:[],source}
 assert(m.isStudioPreview(req))
 assert(!m.isStudioPreview({...req,source:{...source,branchId:id3}}))
 assert(!m.isStudioPreview({...req,html:'<script>x</script>'}))
 assert(m.isStudioSave({...scope,documentType:'sales.invoice',name:'Template',layout,assetHandles:[],previous:null,expectedVersion:null}))
 assert(!m.isStudioSave({...scope,documentType:'sales.invoice',name:'Template',layout,assetHandles:[],previous:null,expectedVersion:1}))
 assert(p.isPrintPreviewRequest({source,settings:layout.settings}))
 assert(p.isPrintPreviewRequest({source,settings:layout.settings,template:{id:id3,revision:2}}))
 assert(!p.isPrintPreviewRequest({source,settings:layout.settings,template:{id:'professional-report',revision:2}}))
 assert(!p.isPrintPreviewRequest({source,settings:layout.settings,template:{id:id3,revision:0}}))
})
