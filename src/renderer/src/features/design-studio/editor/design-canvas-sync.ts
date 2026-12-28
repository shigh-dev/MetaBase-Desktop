import type {Editor,ComponentDefinition} from 'grapesjs'
import type {StudioLayout,StudioNode,StudioCanvasNode} from '../../../../../shared/contracts/design-studio/design-document'
import type {PrintDocument} from '../../../../../shared/contracts/printing/printing-document'
import type {StudioAssetView} from '../design-studio.store'
import {canvasNode,canvasWatermark} from './design-components'
function same(a:unknown,b:unknown):boolean{return a===b||JSON.stringify(a)===JSON.stringify(b)}
function content(n:StudioNode|StudioCanvasNode){
 const {style:_style,...rest}=n
 if('rect' in rest){const {rect:_rect,rotation:_rotation,locked,...body}=rest;return {...body,locked}}
 return rest
}
export function syncCanvas(editor:Editor,previous:StudioLayout,next:StudioLayout,doc:PrintDocument,assets:readonly StudioAssetView[]):boolean{
 if(!same(previous.settings,next.settings)||!same(previous.margins,next.margins)||previous.sections.length!==next.sections.length||!!previous.watermark!==!!next.watermark||((previous.watermark?.opacity??0)>0)!==((next.watermark?.opacity??0)>0))return false
 const changed:{old:StudioNode|StudioCanvasNode;next:StudioNode|StudioCanvasNode}[]=[]
 for(let i=0;i<next.sections.length;i++){
  const a=previous.sections[i]!,b=next.sections[i]!
  if(a===b)continue
  if(a.id!==b.id||a.kind!==b.kind)return false
  if(a.kind==='canvas'&&b.kind==='canvas'){
   if(a.height!==b.height||a.nodes.length!==b.nodes.length)return false
   for(let j=0;j<b.nodes.length;j++){const x=a.nodes[j]!,y=b.nodes[j]!;if(x.id!==y.id||x.type!==y.type||x.type==='field'&&y.type==='field'&&x.key!==y.key)return false;if(x!==y)changed.push({old:x,next:y})}
  }else if(a.kind==='flow'&&b.kind==='flow'){
   if(a.gap!==b.gap||a.node.id!==b.node.id||a.node.type!==b.node.type)return false
   if(a.node.type==='table'&&b.node.type==='table'&&a.node.target!==b.node.target)return false
   if(a.node.type==='group'&&b.node.type==='group'&&a.node.group!==b.node.group)return false
   if(a.node.type==='field'&&b.node.type==='field'&&a.node.key!==b.node.key)return false
   if(a.node!==b.node)changed.push({old:a.node,next:b.node})
  }else return false
 }
 const root=editor.getWrapper();if(!root)return false
 const models=changed.map(x=>({x,model:root.find('[data-studio-node="'+x.next.id+'"]')[0]}))
 if(models.some(x=>!x.model))return false
 const w=previous.watermark!==next.watermark&&next.watermark?root.find('[data-studio-watermark]')[0]:null
 if(previous.watermark!==next.watermark&&next.watermark&&!w)return false
 for(const {x,model} of models){
  if(!model||same(x.old,x.next))continue
  const def=canvasNode(x.next,next,doc,assets)
  model.setStyle(def.style as Record<string,string>)
  if('locked' in x.old&&'locked' in x.next&&x.old.locked!==x.next.locked)model.addAttributes(def.attributes as Record<string,string>)
  if(!same(content(x.old),content(x.next)))model.components(def.components as ComponentDefinition[])
 }
 if(w){const def=canvasWatermark(next,doc,assets);if(def){w.setStyle(def.style as Record<string,string>);if(previous.watermark?.value!==next.watermark?.value||previous.watermark?.mode!==next.watermark?.mode)w.components(def.components as ComponentDefinition[])}}
 return true
}
