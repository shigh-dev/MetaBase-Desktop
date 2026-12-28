import {useEffect,useRef,useState} from 'react'
import type {StudioLayout} from '../../../../../shared/contracts/design-studio/design-document'
import type {StudioAssetView} from '../design-studio.store'
import type {StudioText} from '../../../i18n/design-studio/en'
import type {StudioShortcut} from '../editor/design-keyboard'
import {createGrapesEditor,type CanvasState} from '../editor/grapes-editor'
import {ZoomControls,type FitMode} from '../../printing/components/ViewportControls'
import '../../printing/printing-view.css'
interface Props{logoDataUrl?:string;layout:StudioLayout;type:string;assets:readonly StudioAssetView[];selected:string|null;disabled:boolean;t:StudioText;selectedIds:readonly string[];grid:boolean;snap:boolean;rulers:boolean;onKey:(action:StudioShortcut,step:number)=>boolean;onSelect:(id:string,additive?:boolean)=>void;onChange:(l:StudioLayout)=>void}
export default function DesignerCanvas(p:Props){
 const host=useRef<HTMLDivElement>(null),api=useRef<ReturnType<typeof createGrapesEditor>|null>(null),latest=useRef(p),[ready,setReady]=useState(false),[failed,setFailed]=useState(false)
 const [zoom,setZoom]=useState(.75),[mode,setMode]=useState<FitMode>('page')
 latest.current=p
 useEffect(()=>{if(!host.current)return;let editor:ReturnType<typeof createGrapesEditor>|undefined;let live=true
  try{editor=createGrapesEditor(host.current,():CanvasState=>latest.current,(id,additive)=>latest.current.onSelect(id,additive),l=>latest.current.onChange(l),()=>{if(live)setReady(true)},z=>{if(live)setZoom(z)},(action,step)=>latest.current.onKey(action,step));api.current=editor}catch{setFailed(true)}
  return()=>{live=false;api.current=null;editor?.destroy()}
 },[])
 useEffect(()=>{api.current?.paint()},[p.layout,p.assets,p.type,p.logoDataUrl,p.grid,p.rulers,ready])
 useEffect(()=>{api.current?.select(p.selected)},[p.selected,p.selectedIds,ready])
 const fit=(next:'page'|'width')=>{setMode(next);api.current?.setView(next)}
 const manual=(value:number)=>{setMode('manual');api.current?.setView('manual',value)}
 return <section className="ds-canvas" aria-label={p.t.title}>
  <div className="ds-canvas-head"><span className="ds-canvas-note">{p.t.sampleHint}</span><span className="ds-paper-chip"><bdi>{p.layout.settings.paper}</bdi></span></div>
  <div className="ds-canvas-stage">
   <div className="ds-editor" ref={host} aria-label={p.t.title}/>
   {!ready&&<div className="ds-canvas-overlay" role={failed?'alert':'status'}>{!failed&&<span className="ds-spinner" aria-hidden="true"/>}{failed?p.t.error:p.t.loading}</div>}
  </div>
  <footer className="ds-canvas-footer"><ZoomControls labels={p.t} zoom={zoom} mode={mode} onZoom={manual} onFit={fit} disabled={!ready||failed}/></footer>
 </section>
}
