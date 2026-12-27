import grapesjs,{type Editor} from 'grapesjs'
import 'grapesjs/dist/css/grapes.min.css'
import {canvasCss} from './design-style'
import {canvasComponents} from './design-components'
import {sampleStudioDocument} from '../../../../../shared/contracts/design-studio/design-defaults'
import type {StudioLayout,StudioRect} from '../../../../../shared/contracts/design-studio/design-document'
import type {StudioAssetView} from '../design-studio.store'
import {findNode,contentSize,constrainRect} from './design-commands'
import {applyCanvasRect,pointerRect} from './design-adapter'
import {clampZoom,fitZoom,type FitMode} from '../../printing/components/ViewportControls'
export interface CanvasState {logoDataUrl?:string;layout:StudioLayout;type:string;assets:readonly StudioAssetView[];disabled:boolean;selected:string|null}
export function createGrapesEditor(container:HTMLElement,get:()=>CanvasState,onSelect:(id:string)=>void,onChange:(layout:StudioLayout)=>void,onReady:()=>void,onZoom:(scale:number)=>void){
 const editor:Editor=grapesjs.init({container,height:'100%',width:'100%',storageManager:false,undoManager:{trackSelection:false},panels:{defaults:[]},selectorManager:{componentFirst:true},blockManager:{blocks:[]},assetManager:{assets:[],upload:false,uploadFile:()=>undefined},parser:{optionsHtml:{allowScripts:false,allowUnsafeAttr:false,allowUnsafeAttrValue:false}},noticeOnUnload:false,canvas:{styles:[],scripts:[]}})
 let mode:FitMode='page',scale=.75,frameRequest=0,pointerBusy=false
 let disposed=false,loaded=false,cleanFrame:(()=>void)|undefined,last:{layout:StudioLayout;assets:readonly StudioAssetView[];type:string;logoDataUrl?:string}|null=null
 function applyZoom(){
  if(disposed||!loaded||pointerBusy)return
  const doc=editor.Canvas.getDocument(),paper=doc?.querySelector<HTMLElement>('[data-studio-page]')
  if(!doc||!paper)return
  // offsetWidth/Height are unscaled CSS dimensions; zoom only the visible sample, never the AST.
  const next=mode==='manual'?scale:fitZoom(mode,doc.documentElement.clientWidth-36,doc.documentElement.clientHeight-36,paper.offsetWidth,paper.offsetHeight)
  if(next===null)return
  scale=next
  paper.style.setProperty('zoom',String(scale))
  onZoom(scale)
 }
 function scheduleZoom(){if(disposed)return;cancelAnimationFrame(frameRequest);frameRequest=requestAnimationFrame(applyZoom)}
 function setView(next:FitMode,value?:number){mode=next;if(next==='manual'&&value!==undefined)scale=clampZoom(value);applyZoom();scheduleZoom()}
 const observer=new ResizeObserver(scheduleZoom)
 observer.observe(container)
 function paint(){if(disposed||!loaded)return;const s=get();if(last?.layout===s.layout&&last.assets===s.assets&&last.type===s.type&&last.logoDataUrl===s.logoDataUrl)return
  last=s;const sample=sampleStudioDocument(s.type,s.layout.settings.locale);const doc={...sample,branding:{...sample.branding,...(s.logoDataUrl?{logoDataUrl:s.logoDataUrl}:{})}};editor.setComponents(canvasComponents(s.layout,doc,s.assets));editor.UndoManager.clear();select(s.selected);scheduleZoom()
 }
 function bindFrame(){
  cleanFrame?.();const doc=editor.Canvas.getDocument();if(!doc)return
  let drag:{id:string;node:HTMLElement;resize:boolean;startX:number;startY:number;rect:StudioRect;next:StudioRect;layout:StudioLayout;pxPerMm:number;maxWidth:number;maxHeight:number;pointer:number}|null=null
  function down(e:PointerEvent){
   if(e.button!==0)return;const el=(e.target as Element|null)?.closest<HTMLElement>('[data-studio-node]');if(!el)return
   const id=el.dataset.studioNode;if(!id)return;onSelect(id);const s=get(),h=findNode(s.layout,id)
   if(s.disabled||!h||h.section.kind!=='canvas'||!('rect' in h.node)||h.node.locked)return
   const band=el.closest<HTMLElement>('[data-studio-band]');if(!band)return
   const maxWidth=contentSize(s.layout).width,pxPerMm=band.getBoundingClientRect().width/maxWidth;if(!(pxPerMm>0))return
   e.preventDefault();e.stopPropagation()
   pointerBusy=true
   drag={id,node:el,resize:!!(e.target as Element).closest('[data-studio-resize]'),startX:e.clientX,startY:e.clientY,rect:h.node.rect,next:h.node.rect,layout:s.layout,pxPerMm,maxWidth,maxHeight:h.section.height,pointer:e.pointerId}
   try{el.setPointerCapture(e.pointerId)}catch{/* document listeners remain active */}
  }
  function move(e:PointerEvent){const d=drag;if(!d||e.pointerId!==d.pointer)return;e.preventDefault();const r=constrainRect(pointerRect(d.rect,(e.clientX-d.startX)/d.pxPerMm,(e.clientY-d.startY)/d.pxPerMm,d.resize),d.maxWidth,d.maxHeight);d.next=r;Object.assign(d.node.style,{left:r.x+'mm',top:r.y+'mm',width:r.width+'mm',height:r.height+'mm'})}
  function end(e:PointerEvent){const d=drag;if(!d||e.pointerId!==d.pointer)return;drag=null;pointerBusy=false;scheduleZoom();try{d.node.releasePointerCapture(e.pointerId)}catch{};if(e.type==='pointerup'&&!get().disabled&&get().layout===d.layout&&JSON.stringify(d.rect)!==JSON.stringify(d.next))onChange(applyCanvasRect(d.layout,d.id,d.next));else{last=null;paint()}}
  doc.addEventListener('pointerdown',down,true);doc.addEventListener('pointermove',move,true);doc.addEventListener('pointerup',end,true);doc.addEventListener('pointercancel',end,true)
  const onFrameResize=()=>scheduleZoom();doc.defaultView?.addEventListener('resize',onFrameResize)
  const style=doc.createElement('style');style.textContent=canvasCss;doc.head.append(style)
  cleanFrame=()=>{pointerBusy=false;doc.removeEventListener('pointerdown',down,true);doc.removeEventListener('pointermove',move,true);doc.removeEventListener('pointerup',end,true);doc.removeEventListener('pointercancel',end,true);doc.defaultView?.removeEventListener('resize',onFrameResize);style.remove()}
 }
 editor.on('load',()=>{if(disposed)return;loaded=true;bindFrame();paint();onReady()})
 editor.on('component:selected',model=>{const id=model.getAttributes()['data-studio-node'];if(typeof id==='string'&&get().selected!==id)onSelect(id)})
 function select(id:string|null){if(!loaded||disposed)return;const root=editor.getWrapper(),component=id?root?.find('[data-studio-node="'+id+'"]')[0]:undefined;editor.select(component)
  const doc=editor.Canvas.getDocument();doc?.querySelectorAll('[data-studio-selected]').forEach(el=>el.removeAttribute('data-studio-selected'));if(id)doc?.querySelector('[data-studio-node="'+id+'"]')?.setAttribute('data-studio-selected','true')
 }
 return {paint,select,setView,destroy(){disposed=true;observer.disconnect();cancelAnimationFrame(frameRequest);cleanFrame?.();editor.destroy()}}
}
