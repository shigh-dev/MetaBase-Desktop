import type {ComponentDefinition} from 'grapesjs'
import type {StudioCanvasNode,StudioLayout,StudioNode} from '../../../../../shared/contracts/design-studio/design-document'
import type {PrintDocument} from '../../../../../shared/contracts/printing/printing-document'
import {studioPageSize} from '../../../../../shared/contracts/design-studio/design-document'
import {studioFieldTree,studioGroupTree,studioImageStyle,studioNodeStyle,studioRequired,studioRequiredTable,studioSheetClasses,studioTableIndices,studioTableTree,studioWatermarkImageStyle,studioWatermarkStyle,studioText,type StudioVisual} from '../../../../../shared/contracts/design-studio/design-presentation'
import type {StudioAssetView} from '../design-studio.store'
const inert={selectable:false,hoverable:false,draggable:false,droppable:false,editable:false,removable:false,copyable:false,stylable:false,layerable:false}
const escape=(v:string)=>v.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))
const text=(value:string):ComponentDefinition=>({...inert,type:'textnode',content:escape(value)})
const el=(tagName:string,children:ComponentDefinition[],style:Record<string,string>={},attributes:Record<string,string>={}):ComponentDefinition=>({...inert,tagName,components:children,style,attributes})
function visual(v:StudioVisual|string):ComponentDefinition{
 if(typeof v==='string')return text(v)
 return el(v.tag,v.children.map(visual),{...v.style},{...v.attrs})
}
function image(assetId:string,assets:readonly StudioAssetView[],fit='contain',logoDataUrl?:string,watermark=false):ComponentDefinition[]{
 const url=assetId==='branding-logo'?logoDataUrl:assets.find(x=>x.id===assetId)?.url
 return url&&/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(url)?[{...inert,tagName:'img',attributes:{src:url,alt:''},style:watermark?{...studioWatermarkImageStyle}:studioImageStyle(fit)}]:[]
}
function body(n:StudioNode,l:StudioLayout,doc:PrintDocument,assets:readonly StudioAssetView[]):ComponentDefinition[]{
 switch(n.type){
 case 'text':return [visual(studioText(n.text))]
 case 'field':return studioFieldTree(doc,n.key,n.label).map(visual)
 case 'image':return image(n.assetId,assets,n.fit,doc.branding.logoDataUrl)
 case 'shape':return n.shape==='line'?[el('div',[],{height:'0',width:'100%','border-top':'1px solid currentColor'})]:[]
 case 'code':return [el('div',[text(n.format==='qr'?'▦ QR':'▥ CODE128')],{height:'100%',display:'grid','place-items':'center','font-size':'10pt',border:'1px dashed currentColor'})]
 case 'group':return studioGroupTree(doc,n.group).map(visual)
 case 'table':return studioTableIndices(doc,l,n).flatMap(i=>studioTableTree(doc.tables[i]!,n).map(visual))
 }
}
export function canvasNode(n:StudioNode|StudioCanvasNode,l:StudioLayout,d:PrintDocument,a:readonly StudioAssetView[]):ComponentDefinition{
 const c='rect' in n?n:null,children=body(n,l,d,a),s=studioNodeStyle(n,l.settings.monochrome)
 const attrs={'data-studio-node':n.id,'data-studio-movable':String(!!c&&!c.locked),class:c?'studio-canvas-node':'studio-flow'}
 const flow=l.sections.find(x=>x.kind==='flow'&&x.node.id===n.id)
 const gap:Record<string,string>=flow?.kind==='flow'?{'margin-top':flow.gap+'mm'}:{}
 return {...el(c?'div':'section',[...children,...(c&&!c.locked?[el('span',[],{}, {'data-studio-resize':'true'})]:[])],{...s,...gap,...(!c&&!children.length?{display:'none'}:{})},attrs),selectable:true,hoverable:true}
}
export function canvasWatermark(l:StudioLayout,d:PrintDocument,assets:readonly StudioAssetView[]):ComponentDefinition|null{
 const w=l.watermark
 return w?el('div',w.mode==='text'?[visual(studioText(w.value))]:image(w.value,assets,'contain',d.branding.logoDataUrl,true),studioWatermarkStyle(w,l.settings.monochrome),{'data-studio-watermark':'true',class:'studio-watermark'}):null
}
export function canvasComponents(l:StudioLayout,d:PrintDocument,assets:readonly StudioAssetView[]):ComponentDefinition[]{
 const p=studioPageSize(l.settings),m=l.margins,watermark=canvasWatermark(l,d,assets),required=studioRequired(d,l)
 const parts=l.sections.map(s=>s.kind==='canvas'?el('section',s.nodes.map(n=>canvasNode(n,l,d,assets)),{height:s.height+'mm'},{'data-studio-band':s.id,class:'studio-band'}):canvasNode(s.node,l,d,assets))
 if(required.content.length||required.tables.length)parts.push(el('section',[...required.content.map(visual),...(required.tables.length?[el('div',required.tables.map(visual),studioNodeStyle(studioRequiredTable,l.settings.monochrome))]:[])],{},{class:'studio-required'}))
 return [el('main',[el('div',[...(watermark?[watermark]:[]),el('main',parts,{},{class:'studio-content'})],{'min-height':(p.height-m.top-m.bottom)+'mm'},{class:studioSheetClasses(l,p.width)})],{position:'relative',background:'#ffffff',width:p.width+'mm','min-height':p.height+'mm',padding:m.top+'mm '+m.right+'mm '+m.bottom+'mm '+m.left+'mm',margin:'14px auto','box-shadow':'0 3px 12px #0002',direction:l.settings.direction},{'data-studio-page':'true'})]
}
