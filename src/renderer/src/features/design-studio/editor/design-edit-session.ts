import type {StudioLayout} from '../../../../../shared/contracts/design-studio/design-document'
export interface EditHistory {past:StudioLayout[];future:StudioLayout[];key:string|null;at:number}
export const emptyHistory=():EditHistory=>({past:[],future:[],key:null,at:0})
export function recordEdit(h:EditHistory,previous:StudioLayout,key?:string,now=Date.now()):EditHistory{
 const merge=!!key&&key===h.key&&now-h.at<650&&h.future.length===0
 return {past:merge?h.past:[...h.past.slice(-39),previous],future:[],key:key??null,at:now}
}
export function undoEdit(h:EditHistory,current:StudioLayout):{layout:StudioLayout;history:EditHistory}|null{
 const layout=h.past.at(-1);return layout?{layout,history:{past:h.past.slice(0,-1),future:[current,...h.future].slice(0,40),key:null,at:0}}:null
}
export function redoEdit(h:EditHistory,current:StudioLayout):{layout:StudioLayout;history:EditHistory}|null{
 const layout=h.future[0];return layout?{layout,history:{past:[...h.past,current].slice(-40),future:h.future.slice(1),key:null,at:0}}:null
}
