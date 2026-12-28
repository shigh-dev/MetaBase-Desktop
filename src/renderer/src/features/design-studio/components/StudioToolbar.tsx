import {Save,FilePlus,Eye,Undo2,Redo2,Upload,Download,Printer,Maximize2,Minimize2,PanelLeft,PanelRight,Copy,LayoutGrid,Magnet,Ruler} from 'lucide-react'
import {Link} from 'react-router'
import type {StudioEditorState} from '../design-studio.store'
import type {StudioText} from '../../../i18n/design-studio/en'
interface Props{
 state:StudioEditorState;t:StudioText;create:()=>void;save:()=>void;saveAs:()=>void;grid:boolean;snap:boolean;rulers:boolean;toggleGrid:()=>void;toggleSnap:()=>void;toggleRulers:()=>void;preview:()=>void;undo:()=>void;redo:()=>void;canUndo:boolean;canRedo:boolean;importTemplate:()=>void;exportTemplate:()=>void;setName:(n:string)=>void
 fullscreen:boolean;toggleFullscreen:()=>void;tools:boolean;properties:boolean;toggleTools:()=>void;toggleProperties:()=>void
}
export default function StudioToolbar(p:Props){
 const {state,t}=p,disabled=state.busy||state.loading||!state.catalog,archived=state.current?.status==='ARCHIVED'||state.current?.status==='SUPERSEDED'
 const FullscreenIcon=p.fullscreen?Minimize2:Maximize2,fullLabel=p.fullscreen?t.exitFullscreen:t.fullscreen
 return <header className="ds-toolbar">
  <div className="ds-title">
   <div className="ds-brand"><h1>{t.title}</h1><span className="ds-toolbar-divider"/><label className="ds-name"><span className="ds-sr">{t.name}</span><input maxLength={100} value={state.name} disabled={disabled} placeholder={t.name} onChange={e=>p.setName(e.target.value)}/></label><span className={'ds-status '+(state.dirty?'ds-status-dirty':'')} role="status">{state.dirty?t.dirty:state.current?t.saved:''}</span></div>
   <div className="ds-actions">
    <Link className="ds-btn ds-link" to="/design-studio/reports"><Printer size={16}/><span>{t.reports}</span></Link>
    <button className="ds-btn ds-compact" type="button" onClick={p.toggleFullscreen} aria-pressed={p.fullscreen} aria-label={fullLabel} title={fullLabel}><FullscreenIcon size={18}/></button>
   </div>
  </div>
  <div className="ds-toolbar-actions">
   <div className="ds-actions" role="group" aria-label={t.fileActions}>
    <button className="ds-btn" type="button" disabled={disabled} onClick={p.create}><FilePlus size={17}/><span>{t.new}</span></button>
    <button className="ds-btn ds-primary" type="button" disabled={disabled||archived||!state.name.trim()} onClick={p.save}><Save size={17}/><span>{t.save}</span></button>
    <button className="ds-btn" type="button" disabled={disabled} onClick={p.saveAs} title={t.saveAs+' (Ctrl+Shift+S)'}><Copy size={16}/><span>{t.saveAs}</span></button>
    <button className="ds-btn" type="button" disabled={disabled} onClick={p.preview}><Eye size={17}/><span>{t.preview}</span></button>
    <span className="ds-toolbar-divider"/>
    <button className="ds-btn ds-compact" type="button" disabled={disabled||!p.canUndo} onClick={p.undo} aria-label={t.undo} title={t.undo}><Undo2 size={17}/></button>
    <button className="ds-btn ds-compact" type="button" disabled={disabled||!p.canRedo} onClick={p.redo} aria-label={t.redo} title={t.redo}><Redo2 size={17}/></button>
    <span className="ds-toolbar-divider"/>
    <button className="ds-btn ds-compact" type="button" disabled={disabled} onClick={p.importTemplate} aria-label={t.import} title={t.import}><Upload size={17}/></button>
    <button className="ds-btn ds-compact" type="button" disabled={disabled||!state.current||state.dirty} onClick={p.exportTemplate} aria-label={t.export} title={t.export}><Download size={17}/></button>
   </div>
   <div className="ds-actions" role="group" aria-label={t.view}>
    <button className="ds-btn ds-compact" type="button" onClick={p.toggleGrid} aria-pressed={p.grid} title={t.grid} aria-label={t.grid}><LayoutGrid size={17}/></button>
    <button className="ds-btn ds-compact" type="button" onClick={p.toggleSnap} aria-pressed={p.snap} title={t.snap} aria-label={t.snap}><Magnet size={17}/></button>
    <button className="ds-btn ds-compact" type="button" onClick={p.toggleRulers} aria-pressed={p.rulers} title={t.rulers} aria-label={t.rulers}><Ruler size={17}/></button>
    <button className="ds-btn ds-compact" type="button" onClick={p.toggleTools} aria-pressed={p.tools} aria-label={p.tools?t.hideTools:t.showTools} title={p.tools?t.hideTools:t.showTools}><PanelLeft size={18}/></button>
    <button className="ds-btn ds-compact" type="button" onClick={p.toggleProperties} aria-pressed={p.properties} aria-label={p.properties?t.hideProperties:t.showProperties} title={p.properties?t.hideProperties:t.showProperties}><PanelRight size={18}/></button>
   </div>
  </div>
 </header>
}
