import type {StudioLayout,StudioRect} from '../../../../../shared/contracts/design-studio/design-document'
import {constrainRect,contentSize,findNode,replaceNode} from './design-commands'
export function applyCanvasRect(l:StudioLayout,id:string,r:StudioRect):StudioLayout{
 const hit=findNode(l,id);if(!hit||hit.section.kind!=='canvas'||!('rect' in hit.node)||hit.node.locked)return l
 const rect=constrainRect(r,contentSize(l).width,hit.section.height)
 if(rect.x===hit.node.rect.x&&rect.y===hit.node.rect.y&&rect.width===hit.node.rect.width&&rect.height===hit.node.rect.height)return l
 return replaceNode(l,id,n=>'rect' in n?{...n,rect}:n)
}
export function pointerRect(r:StudioRect,dx:number,dy:number,resize:boolean):StudioRect{
 return resize?{...r,width:r.width+dx,height:r.height+dy}:{...r,x:r.x+dx,y:r.y+dy}
}
