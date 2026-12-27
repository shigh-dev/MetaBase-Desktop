import {test} from 'node:test'
import assert from 'node:assert/strict'
import {renderStudioDocument} from '../../src/main/modules/design-studio/design-studio.render.ts'
import {defaultStudioLayout,sampleStudioDocument} from '../../src/shared/contracts/design-studio/design-defaults.ts'
import {isStudioLayout} from '../../src/shared/contracts/design-studio/design-validation.ts'
import {addBlock,contentSize,reflowPage} from '../../src/renderer/src/features/design-studio/editor/design-commands.ts'
import {applyCanvasRect} from '../../src/renderer/src/features/design-studio/editor/design-adapter.ts'
const dataUrl='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/WZkAAAAASUVORK5CYII='
test('structured layouts render 3 languages, paper profiles and required financial data',()=>{
 for(const l of ['fa','ps','en'])for(const paper of ['A4','A5','Letter','Legal','80mm','58mm']){
  const layout=defaultStudioLayout(l,paper),doc=sampleStudioDocument('sales.invoice',l)
  const html=renderStudioDocument(doc,{layout,assets:[]})
  assert(html.includes('script-src \'none\''));assert(html.includes('270'));assert(html.includes('SAMPLE-001'));assert(html.includes('data:'))
 }
})
test('literal content and required sections: no injected elements, no silent omitted totals',()=>{
 const layout=defaultStudioLayout('en'),doc=sampleStudioDocument('sales.invoice','en')
 const adjusted={...layout,sections:[{id:'text-section',kind:'flow',gap:1,node:{id:'custom',type:'text',text:'<script>alert(1)</script><img src=x onerror=alert(1)>',style:layout.sections[0].nodes[0].style}}]}
 const html=renderStudioDocument(doc,{layout:adjusted,assets:[]})
 assert(!html.includes('<script>alert'));assert(!html.includes('<img src=x'));assert(html.includes('&lt;script&gt;'));assert(html.includes('270'));assert(html.includes('SAMPLE-001'))
})
test('watermark raster stays local; opacity and positions constrained',()=>{
 const layout=defaultStudioLayout('en'),asset={id:'ad',mime:'image/png',width:1,height:1,chars:dataUrl.length,dataUrl}
 layout.watermark={mode:'image',value:'ad',opacity:15,rotation:-15,width:80,height:40,x:5,y:5,color:'#123456',font:'Arial',repeat:'all'}
 const doc=sampleStudioDocument('sales.invoice','en'),html=renderStudioDocument(doc,{layout,assets:[asset]})
 assert(html.includes(dataUrl));assert(html.includes('opacity:0.15'));assert(html.includes('position:fixed'))
 layout.watermark.opacity=46;assert.throws(()=>renderStudioDocument(doc,{layout,assets:[asset]}),/INVALID_STUDIO_PROJECT/)
})
test('designer commands keep bounded coordinates; locked element unchanged; resize to thermal',()=>{
 const layout=defaultStudioLayout('fa'),added=addBlock(layout,'text','title','متن');assert(added&&isStudioLayout(added.layout))
 const moved=applyCanvasRect(added.layout,added.id,{x:999,y:-20,width:999,height:999});assert(isStudioLayout(moved))
 const node=moved.sections.find(s=>s.kind==='canvas'&&s.nodes.some(n=>n.id===added.id)).nodes.find(n=>n.id===added.id);assert(node.rect.x+node.rect.width<=contentSize(moved).width+.001)
 node.locked=true;assert.equal(applyCanvasRect(moved,node.id,{x:0,y:0,width:1,height:1}),moved)
 const thermal=reflowPage(moved,{...moved.settings,paper:'58mm',orientation:'portrait'},{top:4,right:4,bottom:4,left:4});assert(thermal&&isStudioLayout(thermal))
})
