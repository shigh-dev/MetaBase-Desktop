import {ArrowLeft,ArrowRight,Maximize,Minus,Plus,Scaling} from 'lucide-react'

export type FitMode='page'|'width'|'manual'
export const MIN_ZOOM=.05,MAX_ZOOM=3
export function clampZoom(value:number){return Number.isFinite(value)?Math.min(MAX_ZOOM,Math.max(MIN_ZOOM,Math.round(value*100)/100)):1}
export function fitZoom(mode:Exclude<FitMode,'manual'>,availableWidth:number,availableHeight:number,paperWidth:number,paperHeight:number):number|null{
 if(![availableWidth,availableHeight,paperWidth,paperHeight].every(n=>Number.isFinite(n)&&n>0))return null
 const scale=mode==='width'?availableWidth/paperWidth:Math.min(availableWidth/paperWidth,availableHeight/paperHeight)
 return clampZoom(Math.floor(scale*100)/100)
}
export interface ZoomLabels{zoomIn:string;zoomOut:string;reset:string;fitPage:string;fitWidth:string;zoom:string}
export function ZoomControls({labels,zoom,mode,onZoom,onFit,disabled=false}:{labels:ZoomLabels;zoom:number;mode:FitMode;onZoom:(z:number)=>void;onFit:(mode:'page'|'width')=>void;disabled?:boolean}){
 return <div className="pv-controls pv-zoom" aria-label={labels.zoom} role="group">
  <button type="button" className="pv-icon" disabled={disabled||zoom<=MIN_ZOOM} aria-label={labels.zoomOut} title={labels.zoomOut} onClick={()=>onZoom(clampZoom(zoom-(zoom<.25?.05:.1)))}><Minus size={17}/></button>
  <button type="button" className="pv-scale" disabled={disabled} onClick={()=>onZoom(1)} aria-label={labels.reset} title={labels.reset}><bdi>{Math.round(zoom*100)}%</bdi></button>
  <button type="button" className="pv-icon" disabled={disabled||zoom>=MAX_ZOOM} aria-label={labels.zoomIn} title={labels.zoomIn} onClick={()=>onZoom(clampZoom(zoom+(zoom<.25?.05:.1)))}><Plus size={17}/></button>
  <span className="pv-separator" aria-hidden="true"/>
  <button type="button" className="pv-icon" disabled={disabled} aria-pressed={mode==='page'} title={labels.fitPage} aria-label={labels.fitPage} onClick={()=>onFit('page')}><Maximize size={16}/></button>
  <button type="button" className="pv-icon" disabled={disabled} aria-pressed={mode==='width'} title={labels.fitWidth} aria-label={labels.fitWidth} onClick={()=>onFit('width')}><Scaling size={16}/></button>
 </div>
}
export function PageControls({page,pages,setPage,previous,next,label,disabled=false}:{page:number;pages:number;setPage:(v:number)=>void;previous:string;next:string;label:string;disabled?:boolean}){
 return <div className="pv-controls pv-pages" dir="ltr" role="group" aria-label={label}>
  <button type="button" className="pv-icon" aria-label={previous} title={previous} disabled={disabled||page<=1||!pages} onClick={()=>setPage(page-1)}><ArrowLeft size={16}/></button>
  <bdi className="pv-count" aria-live="polite">{pages?Math.min(page,pages):0} / {pages}</bdi>
  <button type="button" className="pv-icon" aria-label={next} title={next} disabled={disabled||!pages||page>=pages} onClick={()=>setPage(page+1)}><ArrowRight size={16}/></button>
 </div>
}
