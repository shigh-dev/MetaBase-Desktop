import {useCallback,useEffect,useRef,useState} from 'react'
import {useBlocker} from 'react-router'
import {Layers,LayoutGrid,Files,SlidersHorizontal,FileText,Droplets,Database,X} from 'lucide-react'
import WorkspaceLayout from '../workspace/WorkspaceLayout'
import {STUDIO_PERMISSIONS,type StudioScope} from '../../../../shared/contracts/design-studio/design-studio'
import {STUDIO_CATALOG,studioSource} from '../../../../shared/contracts/design-studio/design-catalog'
import {studioReferencedAssets} from '../../../../shared/contracts/design-studio/design-validation'
import type {StudioLayout} from '../../../../shared/contracts/design-studio/design-document'
import type {PrintLocale} from '../../../../shared/contracts/printing/printing-template'
import type {PrintSource} from '../../../../shared/contracts/printing/printing'
import {useStudioEditor} from './design-studio.store'
import {addBlock,allNodeIds,deleteSelection,nudgeNodes,copyNodes,pasteNodes,alignNodes,type AlignCommand,type StudioClipboardItem,type BlockKind} from './editor/design-commands'
import {bindStudioKeys,type StudioShortcut} from './editor/design-keyboard'
import {emptyHistory,recordEdit,undoEdit,redoEdit} from './editor/design-edit-session'
import StudioToolbar from './components/StudioToolbar'
import StudioWindow from './components/StudioWindow'
import TemplateLibrary from './components/TemplateLibrary'
import StudioBlocks from './components/StudioBlocks'
import StudioLayers from './components/StudioLayers'
import DesignerCanvas from './components/DesignerCanvas'
import StudioInspector from './components/StudioInspector'
import PageSetupPanel from './components/PageSetupPanel'
import WatermarkPanel from './components/WatermarkPanel'
import ReportSourcePicker from './components/ReportSourcePicker'
import StudioPreview from './components/StudioPreview'
import en from '../../i18n/design-studio/en'
import fa from '../../i18n/design-studio/fa'
import ps from '../../i18n/design-studio/ps'
import '../printing/printing-view.css'
import './design-studio.css'
export const studioText=(l:PrintLocale)=>l==='fa'?fa:l==='ps'?ps:en
const leftPanels=[['template',Files],['blocks',LayoutGrid],['layers',Layers]] as const
const rightPanels=[['inspector',SlidersHorizontal],['page',FileText],['watermark',Droplets],['source',Database]] as const
function EditorWorkspace({scope,locale}:{scope:StudioScope;locale:PrintLocale}){
 const t=studioText(locale),[type,setType]=useState('sales.invoice'),[selected,setSelected]=useState<string|null>(null),[notice,setNotice]=useState(''),[panel,setPanel]=useState<'inspector'|'page'|'watermark'|'source'>('inspector')
 const [fullscreen,setFullscreen]=useState(true),[tools,setTools]=useState(()=>window.innerWidth>=1051),[properties,setProperties]=useState(()=>window.innerWidth>=1200),[leftPanel,setLeftPanel]=useState<'template'|'blocks'|'layers'>('blocks')
 const {state,store}=useStudioEditor(scope,type,locale)
 const [selectedIds,setSelectedIds]=useState<string[]>([]),[grid,setGrid]=useState(false),[snap,setSnap]=useState(false),[rulers,setRulers]=useState(false)
 const [saveAsName,setSaveAsName]=useState<string|null>(null)
 const clipboard=useRef<StudioClipboardItem[]>([])
 function choose(id:string|null,additive=false){
  if(!id){setSelected(null);setSelectedIds([]);return}
  if(!additive){setSelected(id);setSelectedIds([id]);return}
  const next=selectedIds.includes(id)?selectedIds.filter(x=>x!==id):[...selectedIds,id]
  setSelectedIds(next);setSelected(next.at(-1)??null)
 }
 function chooseMany(ids:string[]){setSelectedIds(ids);setSelected(ids.at(-1)??null)}

 const displayAssets=state.assets
 const [source,setSource]=useState<{value:PrintSource|null;valid:boolean}>({value:null,valid:true})
 const sourceChange=useCallback((value:PrintSource|null,valid:boolean)=>setSource({value,valid}),[])
 const [history,setHistory]=useState(emptyHistory)
 const historyKey=useRef(''),busy=state.loading||state.busy||!state.catalog||!state.catalog.sources.some(s=>s.type===type)
 const descriptor=studioSource(type)!
 const canLeave=()=>!state.dirty||window.confirm(t.unsaved)
 const blocker=useBlocker(({currentLocation,nextLocation})=>state.dirty&&currentLocation.pathname!==nextLocation.pathname&&nextLocation.pathname.startsWith('/design-studio'))
 useEffect(()=>{if(blocker.state==='blocked'){if(window.confirm(t.unsaved))blocker.proceed();else blocker.reset()}},[blocker,t.unsaved])
 useEffect(()=>{if(!state.dirty)return;const fn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''};window.addEventListener('beforeunload',fn);return()=>window.removeEventListener('beforeunload',fn)},[state.dirty])
 useEffect(()=>{if(state.catalog&&!state.catalog.sources.some(x=>x.type===type)&&state.catalog.sources[0])setType(state.catalog.sources[0].type)},[state.catalog,type])
 useEffect(()=>{const k=type+':'+(state.current?.id??'new')+':'+(state.current?.version??0);if(historyKey.current!==k){historyKey.current=k;setHistory(emptyHistory());setSelected(null);setSelectedIds([]);clipboard.current=[]}},[type,state.current?.id,state.current?.version])
 const change=useCallback((layout:StudioLayout,key?:string)=>{
  const before=store.getSnapshot()
  if(before.loading||before.busy||!before.catalog||layout===before.layout)return
  if(store.setLayout(layout)){setNotice('');setHistory(h=>recordEdit(h,before.layout,key))}
  else setNotice(t.limit)
 },[store,t.limit])
 const undo=()=>{const current=store.getSnapshot(),r=undoEdit(history,current.layout);if(r&&[...studioReferencedAssets(r.layout)].every(id=>current.assets.some(a=>a.id===id))&&store.setLayout(r.layout)){setHistory(r.history);choose(null)}}
 const redo=()=>{const current=store.getSnapshot(),r=redoEdit(history,current.layout);if(r&&[...studioReferencedAssets(r.layout)].every(id=>current.assets.some(a=>a.id===id))&&store.setLayout(r.layout)){setHistory(r.history);choose(null)}}
 const reset=()=>{choose(null);clipboard.current=[];setHistory(emptyHistory());setNotice('')}
 const save=()=>{if(!busy&&state.name.trim()&&(!state.current||state.current.status==='DRAFT'||state.current.status==='ACTIVE'))void store.save()}
 const saveAs=()=>{if(!busy)setSaveAsName((state.name.trim()?state.name.trim()+' — ':'')+t.copyName)}
 const paste=(items:readonly StudioClipboardItem[])=>{const r=pasteNodes(store.getSnapshot().layout,items);if(r){change(r.layout);chooseMany(r.ids)}else if(items.length)setNotice(t.limit)}
 const align=(cmd:AlignCommand)=>change(alignNodes(store.getSnapshot().layout,selectedIds,cmd))
 const onKey=(action:StudioShortcut,step:number):boolean=>{
  if(busy||state.previewBytes||saveAsName!==null)return false
  const l=store.getSnapshot().layout
  switch(action){
   case 'delete':change(deleteSelection(l,selectedIds));choose(null);return true
   case 'left':case 'right':case 'up':case 'down':change(nudgeNodes(l,selectedIds,action==='left'?-step:action==='right'?step:0,action==='up'?-step:action==='down'?step:0),'nudge:'+selectedIds.join(','));return true
   case 'copy':clipboard.current=copyNodes(l,selectedIds);return true
   case 'paste':paste(clipboard.current);return true
   case 'duplicate':paste(copyNodes(l,selectedIds));return true
   case 'all':chooseMany(allNodeIds(l));return true
   case 'undo':undo();return true
   case 'redo':redo();return true
   case 'save':save();return true
   case 'saveAs':saveAs();return true
   case 'escape':choose(null);return true
  }
 }
 const keyRef=useRef(onKey);keyRef.current=onKey
 useEffect(()=>bindStudioKeys(document,(action,step)=>{
  const active=document.activeElement
  if(!active?.closest('dialog.design-studio'))return false
  return keyRef.current(action,step)
 }),[])
 const revealProperties=()=>{setProperties(true);if(window.innerWidth<=1050)setTools(false)}
 const add=(kind:BlockKind)=>{const r=addBlock(state.layout,kind,selected,t.text);if(r){change(r.layout);choose(r.id);setPanel('inspector');revealProperties()}else setNotice(t.limit)}
 const activeTypes=state.catalog?.sources??STUDIO_CATALOG
 return <StudioWindow fullscreen={fullscreen} exitFullscreen={()=>setFullscreen(false)} label={t.title} dir={locale==='en'?'ltr':'rtl'}>
  <StudioToolbar state={state} t={t} fullscreen={fullscreen} toggleFullscreen={()=>setFullscreen(v=>!v)} tools={tools} properties={properties} toggleTools={()=>{if(!tools&&window.innerWidth<=1050)setProperties(false);setTools(v=>!v)}} toggleProperties={()=>{if(!properties&&window.innerWidth<=1050)setTools(false);setProperties(v=>!v)}}
   create={()=>{if(canLeave()){store.newDraft();reset()}}}
   save={save} saveAs={saveAs} grid={grid} snap={snap} rulers={rulers} toggleGrid={()=>setGrid(v=>!v)} toggleSnap={()=>setSnap(v=>!v)} toggleRulers={()=>setRulers(v=>!v)}
   preview={()=>{if(source.valid)void store.preview(source.value);else{setNotice(t.invalid);setPanel('source');revealProperties()}}}
   undo={undo} redo={redo} canUndo={history.past.length>0} canRedo={history.future.length>0}
   importTemplate={()=>{if(canLeave()){reset();void store.importTemplate()}}}
   exportTemplate={()=>{if(state.current)void store.exportTemplate(state.current)}} setName={store.setName}/>
  {saveAsName!==null&&<form className="ds-save-as" onSubmit={e=>{e.preventDefault();const name=saveAsName.trim();if(name&&name.length<=100){setSaveAsName(null);void store.save(name)}}}>
   <label>{t.saveAs}<input autoFocus maxLength={100} value={saveAsName} onChange={e=>setSaveAsName(e.target.value)}/></label>
   <button type="submit" className="ds-btn ds-primary" disabled={busy||!saveAsName.trim()}>{t.save}</button><button type="button" className="ds-btn" onClick={()=>setSaveAsName(null)}>{t.close}</button>
  </form>}
  <div className="ds-meta">
   <label><span>{t.type}</span><select value={type} disabled={state.busy} onChange={e=>{if(canLeave()){reset();setSource({value:null,valid:true});setType(e.target.value)}}}>{activeTypes.map(x=><option key={x.type} value={x.type}>{x.label[locale]}</option>)}</select></label>
   <span className="ds-document-info"><bdi>{state.layout.settings.paper}</bdi> · {state.layout.settings.orientation==='landscape'?t.landscape:t.portrait}</span>
   {state.loading||state.busy?<span className="ds-working" role="status"><span className="ds-spinner" aria-hidden="true"/>{t.loading}</span>:null}
  </div>
  {(state.error||notice)&&<div className="ds-notice" role="alert"><span>{state.error?<>{t.error} <bdi>{state.error}</bdi></>:notice}</span><button className="ds-btn ds-compact" type="button" disabled={state.busy} onClick={()=>{setNotice('');if(state.error){if(!state.catalog)store.start();else store.clearError()}}} aria-label={!state.catalog?t.refresh:t.close} title={!state.catalog?t.refresh:t.close}>{!state.catalog?t.refresh:<X size={15}/>}</button></div>}
  <div className="ds-workbench" data-tools={tools} data-properties={properties}>
   <aside className="ds-sidebar ds-tools" hidden={!tools} aria-label={t.tools}>
    <div className="ds-sidebar-header"><strong>{t.tools}</strong><button className="ds-btn ds-compact" type="button" title={t.hideTools} aria-label={t.hideTools} onClick={()=>setTools(false)}><X size={16}/></button></div>
    <nav className="ds-tabs ds-tabs-three" aria-label={t.tools}>{leftPanels.map(([v,Icon])=><button className={leftPanel===v?'is-selected':''} type="button" key={v} onClick={()=>setLeftPanel(v)} aria-pressed={leftPanel===v}><Icon size={17}/><span>{t[v]}</span></button>)}</nav>
    <div className="ds-sidebar-body">
     <div hidden={leftPanel!=='template'}><TemplateLibrary builtin={()=>{if(canLeave()){reset();store.newDraft()}}} openDefault={()=>{if(canLeave()){reset();void store.openDefault()}}} rows={state.templates} current={state.current} busy={busy} dirty={state.dirty} t={t} open={r=>{if(canLeave()){reset();void store.open(r)}}} publish={r=>{if(window.confirm(t.confirmPublish))void store.publish(r)}} archive={r=>{if(window.confirm(t.confirmArchive))void store.archive(r)}} duplicate={r=>{if(canLeave()){reset();void store.duplicate(r)}}} makeDefault={r=>{if(window.confirm(t.confirmDefault))void store.makeDefault(r)}} refresh={()=>void store.refresh()}/></div>
     <div hidden={leftPanel!=='blocks'}><StudioBlocks t={t} disabled={busy} add={add}/></div>
     <div hidden={leftPanel!=='layers'}><StudioLayers t={t} layout={state.layout} selected={selected} selectedIds={selectedIds} disabled={busy} select={(id,additive)=>{choose(id,additive);if(id){setPanel('inspector');revealProperties()}}} change={change} align={align} duplicate={()=>paste(copyNodes(store.getSnapshot().layout,selectedIds))}/></div>
    </div>
   </aside>
   <DesignerCanvas logoDataUrl={state.catalog?.logoDataUrl} layout={state.layout} type={type} assets={displayAssets} disabled={busy} selected={selected} selectedIds={selectedIds} grid={grid} snap={snap} rulers={rulers} onKey={onKey} t={t} onSelect={(id,additive)=>{choose(id,additive);setPanel('inspector')}} onChange={change}/>
   <aside className="ds-sidebar ds-properties" hidden={!properties} aria-label={t.inspector}>
    <div className="ds-sidebar-header"><strong>{panel==='source'?t.real:t[panel]}</strong><button className="ds-btn ds-compact" type="button" title={t.hideProperties} aria-label={t.hideProperties} onClick={()=>setProperties(false)}><X size={16}/></button></div>
    <nav className="ds-tabs ds-tabs-four" aria-label={t.inspector}>{rightPanels.map(([v,Icon])=><button className={panel===v?'is-selected':''} type="button" key={v} onClick={()=>setPanel(v)} aria-pressed={panel===v}><Icon size={17}/><span>{v==='source'?t.real:t[v]}</span></button>)}</nav>
    <div className="ds-sidebar-body">
     {panel==='inspector'&&<StudioInspector layout={state.layout} id={selected} assets={state.assets} change={change} t={t} disabled={busy}/>}
     {panel==='page'&&<PageSetupPanel layout={state.layout} change={change} t={t} disabled={busy} invalid={()=>setNotice(t.invalid)}/>}
     {panel==='watermark'&&<WatermarkPanel layout={state.layout} assets={displayAssets} change={change} pick={store.pickAsset} remove={id=>{if(store.removeAsset(id))setHistory(emptyHistory());else setNotice(t.invalid)}} t={t} disabled={busy}/>}
     <div hidden={panel!=='source'}><ReportSourcePicker key={type} scope={scope} descriptor={descriptor} t={t} disabled={busy} change={sourceChange}/></div>
    </div>
   </aside>
  </div>
  {state.previewBytes&&<StudioPreview bytes={state.previewBytes} t={t} close={store.clearPreview}/>}
 </StudioWindow>
}
export default function DesignStudioPage(){
 return <WorkspaceLayout requiredPermission={{code:STUDIO_PERMISSIONS.MANAGE,scope:'BRANCH'}}>{({auth,workspace,language})=>{const branch=workspace.branches.find(b=>b.id===workspace.device.branchId&&b.legalEntityId===workspace.device.legalEntityId);return branch?<EditorWorkspace key={auth.identity.userId+':'+branch.id+':'+language} scope={{legalEntityId:branch.legalEntityId,branchId:branch.id}} locale={language}/>:<p role="alert">{studioText(language).noBranch}</p>}}</WorkspaceLayout>
}
