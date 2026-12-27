import {DEFAULT_STUDIO_STYLE,STUDIO_LIMITS,studioPageSize,type StudioCanvasNode,type StudioLayout,type StudioNode,type StudioRect,type StudioSection} from '../../../../../shared/contracts/design-studio/design-document'
import {isStudioLayout} from '../../../../../shared/contracts/design-studio/design-validation'
export type BlockKind=StudioNode['type']|'band'
export const mm=(n:number)=>Math.round(n*100)/100
export const uid=()=>crypto.randomUUID()
export const contentSize=(l:StudioLayout)=>{const p=studioPageSize(l.settings);return {width:mm(p.width-l.margins.left-l.margins.right),height:mm(p.height-l.margins.top-l.margins.bottom)}}
export function findNode(l:StudioLayout,id:string|null){for(const s of l.sections){if(s.kind==='flow'){if(s.node.id===id)return {section:s,node:s.node}}else{const node=s.nodes.find(n=>n.id===id);if(node)return {section:s,node}}}return null}
export function constrainRect(r:StudioRect,width:number,height:number):StudioRect{
 const w=mm(Math.max(1,Math.min(width,r.width))),h=mm(Math.max(1,Math.min(height,r.height)))
 return {width:w,height:h,x:mm(Math.max(0,Math.min(width-w,r.x))),y:mm(Math.max(0,Math.min(height-h,r.y)))}
}
export function replaceNode(l:StudioLayout,id:string,fn:(n:StudioNode|StudioCanvasNode)=>StudioNode|StudioCanvasNode):StudioLayout{
 const sections=l.sections.map(s=>s.kind==='flow'?(s.node.id===id?{...s,node:fn(s.node) as StudioNode}:s):{...s,nodes:s.nodes.map(n=>n.id===id?fn(n) as StudioCanvasNode:n)})
 return {...l,sections}
}
export function removeNode(l:StudioLayout,id:string):StudioLayout{
 const sections=l.sections.filter(s=>!(s.kind==='flow'&&s.node.id===id)).map(s=>s.kind==='canvas'?{...s,nodes:s.nodes.filter(n=>n.id!==id)}:s)
 return sections.length?{...l,sections}:l
}
export function moveSection(l:StudioLayout,id:string,delta:number):StudioLayout{
 const sections=[...l.sections],i=sections.findIndex(s=>s.id===id),j=i+delta;if(i<0||j<0||j>=sections.length)return l
 const [s]=sections.splice(i,1);if(s)sections.splice(j,0,s);return {...l,sections}
}
export function addBlock(l:StudioLayout,kind:BlockKind,selected:string|null,text:string):{layout:StudioLayout;id:string|null}|null{
 const size=contentSize(l),id=uid(),base={id,style:{...DEFAULT_STUDIO_STYLE}},found=findNode(l,selected)
 let sections:StudioSection[]=[...l.sections],node:StudioNode
 if(kind==='band'){sections.push({id,kind:'canvas',height:Math.min(32,size.height),nodes:[]});return valid({...l,sections},id)}
 switch(kind){
 case 'text':node={...base,type:'text',text};break
 case 'field':node={...base,type:'field',key:'metadata.number',label:true};break
 case 'image':node={...base,type:'image',assetId:'branding-logo',fit:'contain'};break
 case 'shape':node={...base,type:'shape',shape:'rectangle',style:{...base.style,border:.3}};break
 case 'code':node={...base,type:'code',format:'qr',value:'metadata.number',binding:true};break
 case 'group':node={...base,type:'group',group:'metadata'};break
 case 'table':node={...base,type:'table',target:'all',columns:[],repeatHeader:true,stripes:true,headerColor:'#243B53',headerTextColor:'#FFFFFF',style:{...base.style,border:.18,size:9}};break
 }
 if(node.type==='group'||node.type==='table'){sections.push({id:uid(),kind:'flow',gap:2,node});return valid({...l,sections},id)}
 const chosen=found?.section.kind==='canvas'?found.section:sections.find(s=>s.kind==='canvas'&&s.id===selected)??sections.find(s=>s.kind==='canvas'&&s.nodes.length<40)
 const canvas=chosen?.kind==='canvas'&&chosen.nodes.length<40?chosen:{id:uid(),kind:'canvas' as const,height:Math.min(32,size.height),nodes:[]}
 const rect=constrainRect({x:2+(canvas.nodes.length%5)*3,y:2+(canvas.nodes.length%4)*3,width:node.type==='image'||node.type==='code'?20:45,height:node.type==='image'||node.type==='code'?20:10},size.width,canvas.height)
 const next={...canvas,nodes:[...canvas.nodes,{...node,rect,rotation:0,locked:false} as StudioCanvasNode]}
 sections=sections.some(s=>s.id===canvas.id)?sections.map(s=>s.id===canvas.id?next:s):[...sections,next]
 return valid({...l,sections},id)
}
function valid(layout:StudioLayout,id:string|null){return isStudioLayout(layout)?{layout,id}:null}
export function reflowPage(l:StudioLayout,settings:StudioLayout['settings'],margins:StudioLayout['margins']):StudioLayout|null{
 const candidate={...l,settings,margins},size=contentSize(candidate)
 if(size.width<30||size.height<35)return null
 const sections=l.sections.map(s=>{if(s.kind==='flow')return s;const height=mm(Math.min(s.height,size.height));return {...s,height,nodes:s.nodes.map(n=>({...n,rect:constrainRect(n.rect,size.width,height)}))}})
 const w=l.watermark
 const watermark=w?{...w,...constrainRect(w,size.width,size.height)}:null
 const next={...candidate,sections,watermark};return isStudioLayout(next)?next:null
}
export function resizeBand(l:StudioLayout,id:string,height:number):StudioLayout{
 const size=contentSize(l),h=mm(Math.max(2,Math.min(height,size.height)))
 return {...l,sections:l.sections.map(s=>s.kind==='canvas'&&s.id===id?{...s,height:h,nodes:s.nodes.map(n=>({...n,rect:constrainRect(n.rect,size.width,h)}))}:s)}
}
export const maxNodes=STUDIO_LIMITS.nodes
