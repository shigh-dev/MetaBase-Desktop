import {Printer,Download,Maximize2,Minimize2,Settings2,X} from 'lucide-react'
import type {PrintingText} from '../../../i18n/printing/en'
import {PageControls,ZoomControls,type FitMode} from './ViewportControls'
interface Props{
 t:PrintingText;page:number;pages:number;setPage:(p:number)=>void;zoom:number;mode:FitMode;setZoom:(z:number)=>void;setFit:(m:'page'|'width')=>void
 showSettings:boolean;toggleSettings:()=>void;fullscreen:boolean;toggleFullscreen:()=>void
 close:()=>void;print:()=>void;save:()=>void;disabled:boolean;canPrint:boolean;working:boolean
}
export default function PrintToolbar(p:Props){
 const {t}=p,FullIcon=p.fullscreen?Minimize2:Maximize2,fullLabel=p.fullscreen?t.exitFullscreen:t.fullscreen
 return <header className="pv-toolbar">
  <div className="pv-bar">
   <div className="pv-heading"><Printer size={19}/><h2>{t.preview}</h2></div>
   <div className="pv-actions">
    <button className="pv-button" type="button" title={t.save} disabled={p.disabled} onClick={p.save}><Download size={17}/><span>{t.save}</span></button>
    <button className="pv-button pv-primary" type="button" disabled={p.disabled||!p.canPrint} onClick={p.print}><Printer size={17}/><span>{t.print}</span></button>
    <span className="pv-separator"/>
    <button className="pv-icon" type="button" title={fullLabel} aria-label={fullLabel} aria-pressed={p.fullscreen} onClick={p.toggleFullscreen}><FullIcon size={18}/></button>
    <button className="pv-icon" type="button" title={t.close} aria-label={t.close} disabled={p.working} onClick={p.close}><X size={20}/></button>
   </div>
  </div>
  <div className="pv-bar pv-viewbar">
   <PageControls page={p.page} pages={p.pages} setPage={p.setPage} previous={t.previous} next={t.next} label={t.page} disabled={p.working}/>
   <ZoomControls labels={t} zoom={p.zoom} mode={p.mode} onZoom={p.setZoom} onFit={p.setFit} disabled={!p.pages||p.working}/>
   <button className="pv-button" type="button" onClick={p.toggleSettings} aria-expanded={p.showSettings}><Settings2 size={17}/><span>{t.settings}</span></button>
  </div>
 </header>
}
