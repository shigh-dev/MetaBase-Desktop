import type {ComponentDefinition} from 'grapesjs'
import type {StudioCanvasNode,StudioLayout,StudioNode} from '../../../../../shared/contracts/design-studio/design-document'
import type {PrintDocument} from '../../../../../shared/contracts/printing/printing-document'
import {studioPageSize} from '../../../../../shared/contracts/design-studio/design-document'
import type {StudioAssetView} from '../design-studio.store'
import {componentStyle} from './design-style'
const inert={selectable:false,hoverable:false,draggable:false,droppable:false,editable:false,removable:false,copyable:false,stylable:false,layerable:false}
const text=(value:string):ComponentDefinition=>({...inert,type:'textnode',content:value})
const el=(tagName:string,children:ComponentDefinition[],style:Record<string,string>={},attributes:Record<string,string>={}):ComponentDefinition=>({...inert,tagName,components:children,style,attributes})
function value(doc:PrintDocument,key:string):string{
 if(key==='document.title')return doc.title;if(key==='document.subtitle')return doc.subtitle??''
 if(key==='branding.name')return doc.branding.name
 if(key.startsWith('branding.line.'))return doc.branding.lines[Number(key.split('.').at(-1))]??''
 const [group,k]=key.split('.'),g=group==='party'?doc.party:group==='metadata'?doc.metadata:group==='summary'?doc.summary:undefined
 return g?.fields.find(f=>f.key===k)?.value??'['+key+']'
}
function image(assetId:string,assets:readonly StudioAssetView[],fit='contain',logoDataUrl?:string):ComponentDefinition{
 const url=assetId==='branding-logo'?logoDataUrl:assets.find(x=>x.id===assetId)?.url
 return url&&/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(url)?{...inert,tagName:'img',attributes:{src:url,alt:''},style:{width:'100%',height:'100%','object-fit':fit}}:el('div',[text(assetId==='branding-logo'?'LOGO':'IMAGE')],{height:'100%',display:'grid','place-items':'center',border:'1px dashed #94a3b8',color:'#64748b'})
}
function body(n:StudioNode,doc:PrintDocument,assets:readonly StudioAssetView[]):ComponentDefinition[]{
 switch(n.type){
 case 'text':return [text(n.text)]
 case 'field':return [text((n.label?n.key.split('.').at(-1)+': ':'')+value(doc,n.key))]
 case 'image':return [image(n.assetId,assets,n.fit,doc.branding.logoDataUrl)]
 case 'shape':return n.shape==='line'?[el('div',[],{width:'100%','border-top':'1px solid currentColor'})]:[]
 case 'code':return [el('div',[text(n.format==='qr'?'▦ QR':'▥ CODE128')],{height:'100%',display:'grid','place-items':'center','font-size':'10pt',border:'1px dashed currentColor'})]
 case 'group':{
  const g=n.group
  const data=g==='party'?doc.party:g==='metadata'?doc.metadata:g==='summary'?doc.summary:null
  return data?[el('strong',[text(data.title)]),...data.fields.map(f=>el('div',[text(f.label+': '+f.value)]))]:[el('div',[text(g==='branding'?doc.branding.name:g==='notes'?doc.notes?.join(' • ')??'':g==='signatures'?doc.signatures?.join(' · ')??'':g==='footer'?doc.footer?.join(' · ')??'':g)])]
 }
 case 'table':{
  const matches=doc.tables.filter(t=>n.target==='all'||t.key===n.target)
  if(!matches.length)return [text('['+n.target+']')]
  return matches.flatMap(t=>{
   const order=new Map(n.columns.map((c,i)=>[c.key,i]))
   const cols=t.columns.map((c,i)=>({c,i})).sort((a,b)=>(order.get(a.c.key??'')??100+a.i)-(order.get(b.c.key??'')??100+b.i))
   return [el('strong',[text(t.title)]),el('table',[el('thead',[el('tr',cols.map(({c})=>el('th',[text(c.title)],{'background-color':n.headerColor,color:n.headerTextColor,width:(n.columns.find(x=>x.key===c.key)?.weight??c.weight)+'em','text-align':n.columns.find(x=>x.key===c.key)?.align??c.align??'start'})))]),el('tbody',t.rows.slice(0,3).map((r,i)=>el('tr',cols.map(({c,i})=>el('td',[text(r[i]??'')],{'text-align':c.align??'start'})),{'background-color':n.stripes&&i%2?'#eff3f7':'transparent'})))])]
  })
 }
 }
}
function node(n:StudioNode|StudioCanvasNode,l:StudioLayout,d:PrintDocument,a:readonly StudioAssetView[]):ComponentDefinition{
 const c='rect' in n?n:null,s=componentStyle(n.style,l.settings.monochrome)
 const geometry:Record<string,string>=c?{position:'absolute',left:c.rect.x+'mm',top:c.rect.y+'mm',width:c.rect.width+'mm',height:c.rect.height+'mm',transform:'rotate('+c.rotation+'deg)',overflow:'hidden'}:{position:'relative'}
 const attrs={'data-studio-node':n.id,'data-studio-movable':String(!!c&&!c.locked)}
 return {...el('div',[...body(n,d,a),...(c&&!c.locked?[el('span',[],{}, {'data-studio-resize':'true'})]:[])],{...s,...geometry,...(n.type==='shape'&&n.shape==='ellipse'?{'border-radius':'50%'}:{})},attrs),selectable:true,hoverable:true}
}
export function canvasComponents(l:StudioLayout,d:PrintDocument,assets:readonly StudioAssetView[]):ComponentDefinition[]{
 const p=studioPageSize(l.settings),m=l.margins,w=l.watermark
 const watermark=w?el('div',w.mode==='text'?[text(w.value)]:[image(w.value,assets)],{position:'absolute',left:w.x+'mm',top:w.y+'mm',width:w.width+'mm',height:w.height+'mm',opacity:String(w.opacity/100),transform:'rotate('+w.rotation+'deg)',color:w.color,'font-family':w.font,'font-size':Math.min(48,w.height*2)+'pt',display:'grid','place-items':'center','pointer-events':'none','z-index':'0'}):null
 return [el('main',[el('div',[...(watermark?[watermark]:[]),...l.sections.map(s=>s.kind==='canvas'?el('section',s.nodes.map(n=>node(n,l,d,assets)),{position:'relative',height:s.height+'mm','z-index':'1',outline:'1px dashed #d8e0e8'},{'data-studio-band':s.id}):el('section',[node(s.node,l,d,assets)],{position:'relative','margin-top':s.gap+'mm','z-index':'1'}))],{position:'relative'})],{position:'relative',background:'#ffffff',width:p.width+'mm','min-height':p.height+'mm',padding:m.top+'mm '+m.right+'mm '+m.bottom+'mm '+m.left+'mm',margin:'14px auto','box-shadow':'0 3px 12px #0002',direction:l.settings.direction},{'data-studio-page':'true'})]
}
