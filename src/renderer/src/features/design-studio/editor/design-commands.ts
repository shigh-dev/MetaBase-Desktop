import {DEFAULT_STUDIO_STYLE,STUDIO_LIMITS,studioPageSize,type StudioCanvasNode,type StudioLayout,type StudioNode,type StudioRect,type StudioSection} from '../../../../../shared/contracts/design-studio/design-document'
import {isStudioLayout} from '../../../../../shared/contracts/design-studio/design-validation'
export type BlockKind=StudioNode['type']|'band'|'rectangle'|'ellipse'|'line'|'qr'|'code128'|'header'
export const mm=(n:number)=>Math.round(n*100)/100
export const uid=()=>crypto.randomUUID()
export const contentSize=(l:StudioLayout)=>{const p=studioPageSize(l.settings);return {width:mm(p.width-l.margins.left-l.margins.right),height:mm(p.height-l.margins.top-l.margins.bottom)}}
export function findNode(l:StudioLayout,id:string|null){for(const s of l.sections){if(s.kind==='flow'){if(s.node.id===id)return {section:s,node:s.node}}else{const node=s.nodes.find(n=>n.id===id);if(node)return {section:s,node}}}return null}
export function constrainRect(r:StudioRect,width:number,height:number):StudioRect{
 const w=mm(Math.max(1,Math.min(width,r.width))),h=mm(Math.max(1,Math.min(height,r.height)))
 return {width:w,height:h,x:mm(Math.max(0,Math.min(width-w,r.x))),y:mm(Math.max(0,Math.min(height-h,r.y)))}
}
export function replaceNode(l:StudioLayout,id:string,fn:(n:StudioNode|StudioCanvasNode)=>StudioNode|StudioCanvasNode):StudioLayout{
 const sections=l.sections.map(s=>s.kind==='flow'?(s.node.id===id?{...s,node:fn(s.node) as StudioNode}:s):s.nodes.some(n=>n.id===id)?{...s,nodes:s.nodes.map(n=>n.id===id?fn(n) as StudioCanvasNode:n)}:s)
 return {...l,sections}
}
export function removeNode(l:StudioLayout,id:string):StudioLayout{
 const hit=findNode(l,id);if(!hit){const band=l.sections.find(s=>s.id===id&&s.kind==='canvas');return band?.kind==='canvas'&&l.sections.length>1&&!band.nodes.some(n=>n.locked)?{...l,sections:l.sections.filter(s=>s.id!==id)}:l}if('locked' in hit.node&&hit.node.locked)return l
 const sections=l.sections.filter(s=>!(s.kind==='flow'&&s.node.id===id)).map(s=>s.kind==='canvas'&&s.nodes.some(n=>n.id===id)?{...s,nodes:s.nodes.filter(n=>n.id!==id)}:s)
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
 case 'shape':case 'rectangle':case 'ellipse':case 'line':node={...base,type:'shape',shape:kind==='shape'?'rectangle':kind,style:{...base.style,border:.3}};break
 case 'code':case 'qr':case 'code128':node={...base,type:'code',format:kind==='code128'?'code128':'qr',value:'metadata.number',binding:true};break
 case 'group':case 'header':node={...base,type:'group',group:kind==='header'?'header':'metadata'};break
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

export function selectedNodes(l:StudioLayout,ids:readonly string[]){
 return ids.flatMap(id=>{const h=findNode(l,id);return h?[h]:[]})
}
export function allNodeIds(l:StudioLayout):string[]{return l.sections.flatMap(s=>s.kind==='canvas'?s.nodes.map(n=>n.id):[s.node.id])}
export function deleteSelection(l:StudioLayout,ids:readonly string[]):StudioLayout{
 let next=l;for(const id of ids)next=removeNode(next,id);return next
}
export function moveNodeOrder(l:StudioLayout,id:string,delta:number):StudioLayout{
 const hit=findNode(l,id);if(!hit)return l
 if(hit.section.kind==='flow')return moveSection(l,hit.section.id,delta)
 if('locked' in hit.node&&hit.node.locked)return l
 const nodes=[...hit.section.nodes],i=nodes.findIndex(n=>n.id===id),j=Math.max(0,Math.min(nodes.length-1,i+delta))
 if(i===j)return l
 const [n]=nodes.splice(i,1);if(n)nodes.splice(j,0,n)
 return {...l,sections:l.sections.map(s=>s.id===hit.section.id?{...hit.section,nodes}:s)}
}
export function moveLayerTo(l:StudioLayout,id:string,target:string):StudioLayout{
 if(id===target)return l
 const a=findNode(l,id),b=findNode(l,target)
 if(!a||!b||('locked' in a.node&&a.node.locked))return l
 if(a.section.kind==='flow'&&b.section.kind==='flow')return moveSection(l,a.section.id,l.sections.indexOf(b.section)-l.sections.indexOf(a.section))
 if(a.section.kind!=='canvas'||b.section.kind!=='canvas'||!('rect' in a.node))return l
 const source=a.section,targetSection=b.section,n=a.node
 if(source.id===targetSection.id)return moveNodeOrder(l,id,source.nodes.findIndex(x=>x.id===target)-source.nodes.findIndex(x=>x.id===id))
 if(targetSection.nodes.length>=40)return l
 const rect=constrainRect(n.rect,contentSize(l).width,targetSection.height)
 const nodes=[...targetSection.nodes],index=nodes.findIndex(x=>x.id===target);nodes.splice(Math.max(0,index),0,{...n,rect})
 return {...l,sections:l.sections.map(s=>s.id===source.id?{...source,nodes:source.nodes.filter(x=>x.id!==id)}:s.id===targetSection.id?{...targetSection,nodes}:s)}
}
export function nudgeNodes(l:StudioLayout,ids:readonly string[],dx:number,dy:number):StudioLayout{
 let next=l;for(const {section,node} of selectedNodes(l,ids)){if(section.kind!=='canvas'||!('rect' in node)||node.locked)continue
 const rect=constrainRect({...node.rect,x:node.rect.x+dx,y:node.rect.y+dy},contentSize(l).width,section.height)
 if(rect.x!==node.rect.x||rect.y!==node.rect.y)next=replaceNode(next,node.id,n=>({...n,rect} as StudioCanvasNode))}
 return next
}
export type AlignCommand='left'|'right'|'top'|'bottom'|'centerX'|'centerY'|'distributeX'|'distributeY'
export function alignNodes(l:StudioLayout,ids:readonly string[],how:AlignCommand):StudioLayout{
 const hits=selectedNodes(l,ids).flatMap(h=>h.section.kind==='canvas'&&'rect' in h.node&&!h.node.locked?[{section:h.section,node:h.node}]:[])
 if(!hits.length||hits.some(h=>h.section.id!==hits[0]!.section.id))return l
 const rs=hits.map(h=>h.node.rect),left=Math.min(...rs.map(r=>r.x)),right=Math.max(...rs.map(r=>r.x+r.width)),top=Math.min(...rs.map(r=>r.y)),bottom=Math.max(...rs.map(r=>r.y+r.height))
 const W=contentSize(l).width,H=hits[0]!.section.height
 const x1=hits.length===1?0:left,x2=hits.length===1?W:right,y1=hits.length===1?0:top,y2=hits.length===1?H:bottom
 const horizontal=how==='distributeX',distribute=horizontal||how==='distributeY'
 const sorted=distribute?[...hits].sort((a,b)=>horizontal?a.node.rect.x-b.node.rect.x:a.node.rect.y-b.node.rect.y):hits
 if(distribute&&sorted.length<3)return l
 let cursor=horizontal?left:top
 const gap=distribute?((horizontal?right-left:bottom-top)-rs.reduce((a,r)=>a+(horizontal?r.width:r.height),0))/(rs.length-1):0
 let next=l
 for(const {node} of sorted){const r=node.rect,rect={...r}
  if(how==='left')rect.x=x1;else if(how==='right')rect.x=x2-r.width;else if(how==='centerX')rect.x=(x1+x2-r.width)/2
  else if(how==='top')rect.y=y1;else if(how==='bottom')rect.y=y2-r.height;else if(how==='centerY')rect.y=(y1+y2-r.height)/2
  else if(horizontal){rect.x=cursor;cursor+=r.width+gap}else{rect.y=cursor;cursor+=r.height+gap}
  next=replaceNode(next,node.id,n=>({...n,rect:constrainRect(rect,W,H)} as StudioCanvasNode))
 }
 return next
}
export interface StudioClipboardItem {node:StudioNode|StudioCanvasNode;sectionId:string;gap:number;height:number}
export function copyNodes(l:StudioLayout,ids:readonly string[]):StudioClipboardItem[]{
 return selectedNodes(l,ids).map(({section,node})=>({node:structuredClone(node),sectionId:section.id,gap:section.kind==='flow'?section.gap:0,height:section.kind==='canvas'?section.height:22}))
}
export function pasteNodes(l:StudioLayout,items:readonly StudioClipboardItem[]):{layout:StudioLayout;ids:string[]}|null{
 let next=l;const ids:string[]=[]
 for(const item of items){
  const id=uid(),n=structuredClone(item.node)
  if('rect' in n){
   const found=next.sections.find(s=>s.kind==='canvas'&&s.id===item.sectionId)
   const band=found?.kind==='canvas'&&found.nodes.length<40?found:{id:uid(),kind:'canvas' as const,height:Math.min(item.height,contentSize(next).height),nodes:[]}
   const pasted:StudioCanvasNode={...n,id,locked:false,rect:constrainRect({...n.rect,x:n.rect.x+2,y:n.rect.y+2},contentSize(next).width,band.height)}
   const replacement={...band,nodes:[...band.nodes,pasted]}
   next={...next,sections:next.sections.some(s=>s.id===band.id)?next.sections.map(s=>s.id===band.id?replacement:s):[...next.sections,replacement]}
  }else{next={...next,sections:[...next.sections,{id:uid(),kind:'flow',gap:item.gap,node:{...n,id}}]}}
  ids.push(id)
 }
 return ids.length&&isStudioLayout(next)?{layout:next,ids}:null
}
