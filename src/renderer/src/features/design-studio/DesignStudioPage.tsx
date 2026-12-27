import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import {useBlocker} from 'react-router'
import {Layers,LayoutGrid,Files,SlidersHorizontal,FileText,Droplets,Database,X} from 'lucide-react'
import WorkspaceLayout from '../workspace/WorkspaceLayout'
import {STUDIO_PERMISSIONS,type StudioScope} from '../../../../shared/contracts/design-studio/design-studio'
import {STUDIO_CATALOG,studioSource} from '../../../../shared/contracts/design-studio/design-catalog'
import {studioReferencedAssets,isStudioLayout} from '../../../../shared/contracts/design-studio/design-validation'
import type {StudioLayout} from '../../../../shared/contracts/design-studio/design-document'
import type {PrintLocale} from '../../../../shared/contracts/printing/printing-template'
import type {PrintSource} from '../../../../shared/contracts/printing/printing'
import {useStudioEditor,type StudioAssetView} from './design-studio.store'
import {studioApi} from './design-studio.api'
import {addBlock,type BlockKind} from './editor/design-commands'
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
 // The existing renderer CSP permits raster data URLs, not blob URLs. Read only
 // server-validated asset handles, and keep the bounded thumbnail data in memory.
 const [imageState,setImageState]=useState<{assets:readonly StudioAssetView[];display:readonly StudioAssetView[]}|null>(null)
 useEffect(()=>{let live=true;const original=state.assets
  void Promise.all(original.map(async a=>{try{const bytes=await studioApi.read({...scope,kind:'asset',handle:a.handle,assetId:a.id});if(!live)return {...a,url:''};let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));const url='data:'+a.mime+';base64,'+btoa(binary);return {...a,url:url.length===a.chars?url:''}}catch{return {...a,url:''}}})).then(display=>{if(live)setImageState({assets:original,display})})
  return()=>{live=false}
 },[state.assets,scope.legalEntityId,scope.branchId])
 const displayAssets=useMemo(()=>imageState?.assets===state.assets?imageState.display:state.assets.map(a=>({...a,url:''})),[state.assets,imageState])
 const [source,setSource]=useState<{value:PrintSource|null;valid:boolean}>({value:null,valid:true})
 const sourceChange=useCallback((value:PrintSource|null,valid:boolean)=>setSource({value,valid}),[])
 const [history,setHistory]=useState<{past:StudioLayout[];future:StudioLayout[]}>({past:[],future:[]})
 const historyKey=useRef(''),busy=state.loading||state.busy||!state.catalog||!state.catalog.sources.some(s=>s.type===type)
 const descriptor=studioSource(type)!
 const canLeave=()=>!state.dirty||window.confirm(t.unsaved)
 const blocker=useBlocker(({currentLocation,nextLocation})=>state.dirty&&currentLocation.pathname!==nextLocation.pathname&&nextLocation.pathname.startsWith('/design-studio'))
 useEffect(()=>{if(blocker.state==='blocked'){if(window.confirm(t.unsaved))blocker.proceed();else blocker.reset()}},[blocker,t.unsaved])
 useEffect(()=>{if(!state.dirty)return;const fn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''};window.addEventListener('beforeunload',fn);return()=>window.removeEventListener('beforeunload',fn)},[state.dirty])
 useEffect(()=>{if(state.catalog&&!state.catalog.sources.some(x=>x.type===type)&&state.catalog.sources[0])setType(state.catalog.sources[0].type)},[state.catalog,type])
 useEffect(()=>{const k=type+':'+(state.current?.id??'new')+':'+(state.current?.version??0);if(historyKey.current!==k){historyKey.current=k;setHistory({past:[],future:[]});setSelected(null)}},[type,state.current?.id,state.current?.version])
 const change=(layout:StudioLayout)=>{if(busy||layout===state.layout)return;if(!isStudioLayout(layout)){setNotice(t.limit);return}if(store.setLayout(layout)){setNotice('');setHistory(h=>({past:[...h.past.slice(-29),state.layout],future:[]}))}}
 const undo=()=>{const prev=history.past.at(-1);if(prev&&[...studioReferencedAssets(prev)].every(id=>state.assets.some(a=>a.id===id))&&store.setLayout(prev))setHistory(h=>({past:h.past.slice(0,-1),future:[state.layout,...h.future].slice(0,30)}))}
 const redo=()=>{const next=history.future[0];if(next&&[...studioReferencedAssets(next)].every(id=>state.assets.some(a=>a.id===id))&&store.setLayout(next))setHistory(h=>({past:[...h.past,state.layout].slice(-30),future:h.future.slice(1)}))}
 const reset=()=>{setSelected(null);setHistory({past:[],future:[]});setNotice('')}
 const revealProperties=()=>{setProperties(true);if(window.innerWidth<=1050)setTools(false)}
 const add=(kind:BlockKind)=>{const r=addBlock(state.layout,kind,selected,t.text);if(r){change(r.layout);setSelected(r.id);setPanel('inspector');revealProperties()}else setNotice(t.limit)}
 const activeTypes=state.catalog?.sources??STUDIO_CATALOG
 return <StudioWindow fullscreen={fullscreen} exitFullscreen={()=>setFullscreen(false)} label={t.title} dir={locale==='en'?'ltr':'rtl'}>
  <StudioToolbar state={state} t={t} fullscreen={fullscreen} toggleFullscreen={()=>setFullscreen(v=>!v)} tools={tools} properties={properties} toggleTools={()=>{if(!tools&&window.innerWidth<=1050)setProperties(false);setTools(v=>!v)}} toggleProperties={()=>{if(!properties&&window.innerWidth<=1050)setTools(false);setProperties(v=>!v)}}
   create={()=>{if(canLeave()){store.newDraft();reset()}}}
   save={()=>void store.save()}
   preview={()=>{if(source.valid)void store.preview(source.value);else{setNotice(t.invalid);setPanel('source');revealProperties()}}}
   undo={undo} redo={redo} canUndo={history.past.length>0} canRedo={history.future.length>0}
   importTemplate={()=>{if(canLeave()){reset();void store.importTemplate()}}}
   exportTemplate={()=>{if(state.current)void store.exportTemplate(state.current)}} setName={store.setName}/>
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
     <div hidden={leftPanel!=='template'}><TemplateLibrary rows={state.templates} current={state.current} busy={busy} dirty={state.dirty} t={t} open={r=>{if(canLeave()){reset();void store.open(r)}}} publish={r=>{if(window.confirm(t.confirmPublish))void store.publish(r)}} archive={r=>{if(window.confirm(t.confirmArchive))void store.archive(r)}} duplicate={r=>{if(canLeave()){reset();void store.duplicate(r)}}} makeDefault={r=>{if(window.confirm(t.confirmDefault))void store.makeDefault(r)}} refresh={()=>void store.refresh()}/></div>
     <div hidden={leftPanel!=='blocks'}><StudioBlocks t={t} disabled={busy} add={add}/></div>
     <div hidden={leftPanel!=='layers'}><StudioLayers t={t} layout={state.layout} selected={selected} disabled={busy} select={id=>{setSelected(id);if(id){setPanel('inspector');revealProperties()}}} change={change}/></div>
    </div>
   </aside>
   <DesignerCanvas logoDataUrl={state.catalog?.logoDataUrl} layout={state.layout} type={type} assets={displayAssets} disabled={busy} selected={selected} t={t} onSelect={id=>{setSelected(id);setPanel('inspector')}} onChange={change}/>
   <aside className="ds-sidebar ds-properties" hidden={!properties} aria-label={t.inspector}>
    <div className="ds-sidebar-header"><strong>{panel==='source'?t.real:t[panel]}</strong><button className="ds-btn ds-compact" type="button" title={t.hideProperties} aria-label={t.hideProperties} onClick={()=>setProperties(false)}><X size={16}/></button></div>
    <nav className="ds-tabs ds-tabs-four" aria-label={t.inspector}>{rightPanels.map(([v,Icon])=><button className={panel===v?'is-selected':''} type="button" key={v} onClick={()=>setPanel(v)} aria-pressed={panel===v}><Icon size={17}/><span>{v==='source'?t.real:t[v]}</span></button>)}</nav>
    <div className="ds-sidebar-body">
     {panel==='inspector'&&<StudioInspector layout={state.layout} id={selected} assets={state.assets} change={change} t={t} disabled={busy}/>}
     {panel==='page'&&<PageSetupPanel layout={state.layout} change={change} t={t} disabled={busy} invalid={()=>setNotice(t.invalid)}/>}
     {panel==='watermark'&&<WatermarkPanel layout={state.layout} assets={displayAssets} change={change} pick={store.pickAsset} remove={id=>{if(store.removeAsset(id))setHistory({past:[],future:[]});else setNotice(t.invalid)}} t={t} disabled={busy}/>}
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
