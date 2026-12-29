import type {ReactNode} from 'react'
import {STUDIO_FONTS,type StudioLayout,type StudioNode,type StudioCanvasNode,type StudioStyle} from '../../../../../shared/contracts/design-studio/design-document'
import {STUDIO_FIELD_KEYS} from '../../../../../shared/contracts/design-studio/design-catalog'
import type {StudioAssetView} from '../design-studio.store'
import type {StudioText} from '../../../i18n/design-studio/en'
import {findNode,replaceNode,contentSize,constrainRect} from '../editor/design-commands'
type N=StudioNode|StudioCanvasNode
const opts=(v:readonly string[],label?:(s:string)=>string)=>v.map(x=><option key={x} value={x}>{label?.(x)??x}</option>)
export default function StudioInspector({layout,id,change,assets,t,disabled}:{layout:StudioLayout;id:string|null;change:(l:StudioLayout,key?:string)=>void;assets:readonly StudioAssetView[];t:StudioText;disabled:boolean}){
 const h=findNode(layout,id)
 if(!h)return <section className="ds-panel"><h3>{t.inspector}</h3><p className="ds-muted">{t.select}</p></section>
 const n=h.node,s=n.style,patch=(v:Partial<N>,key?:string)=>change(replaceNode(layout,n.id,a=>({...a,...v}) as N),key?n.id+':'+key:undefined),style=(v:Partial<StudioStyle>)=>patch({style:{...s,...v}},'style:'+Object.keys(v).join(','))
 const number=(label:string,value:number,min:number,max:number,step:number,apply:(n:number)=>void)=><label>{label}<input type="number" value={value} min={min} max={max} step={step} onChange={e=>{if(e.target.value!==''){const n=Number(e.target.value);if(Number.isFinite(n))apply(Math.round(Math.max(min,Math.min(max,n))*100)/100)}}}/></label>
 const select=(label:string,value:string,children:ReactNode,apply:(v:string)=>void)=><label>{label}<select value={value} onChange={e=>apply(e.target.value)}>{children}</select></label>
 const check=(label:string,checked:boolean,apply:(v:boolean)=>void)=><label className="ds-check"><input type="checkbox" checked={checked} onChange={e=>apply(e.target.checked)}/>{label}</label>
 const color=(label:string,value:string,apply:(v:string)=>void)=><label>{label}<input type="color" value={value} onChange={e=>apply(e.target.value)}/></label>
 const trans=(x:string)=>t[x as keyof StudioText]??x
 const rect='rect' in n?n.rect:null
 return <fieldset className="ds-panel" disabled={disabled}><h3>{t.inspector} · {t[n.type]}</h3>
 {'rect' in n&&rect&&h.section.kind==='canvas'&&<><div className="ds-form-grid">{(['x','y','width','height'] as const).map(k=><div key={k}>{number(k==='x'?'X (mm)':k==='y'?'Y (mm)':t[k],rect[k],k==='x'||k==='y'?0:1,k==='x'||k==='width'?contentSize(layout).width:h.section.kind==='canvas'?h.section.height:1,.5,v=>{if(!n.locked&&h.section.kind==='canvas')patch({rect:constrainRect({...rect,[k]:v},contentSize(layout).width,h.section.height)})})}</div>)}{number(t.rotation,n.rotation,-180,180,1,v=>{if(!n.locked)patch({rotation:v})})}</div>{check(t.lock,n.locked,v=>patch({locked:v}))}</>}
 {h.section.kind==='flow'&&number(t.gap,h.section.gap,0,15,.5,v=>change({...layout,sections:layout.sections.map(x=>x.id===h.section.id&&x.kind==='flow'?{...x,gap:v}:x)}))}
 {n.type==='text'&&<label>{t.text}<textarea rows={3} maxLength={1500} value={n.text} onChange={e=>patch({text:e.target.value},'text')}/></label>}
 {n.type==='field'&&<>{select(t.field,n.key,opts([...new Set([...STUDIO_FIELD_KEYS,n.key])]),key=>patch({key}))}{check(t.label,n.label,label=>patch({label}))}</>}
 {n.type==='image'&&<>{select(t.image,n.assetId,<><option value="branding-logo">{t.logo}</option>{assets.map(a=><option key={a.id} value={a.id}>{a.width} × {a.height} · {a.id.slice(0,6)}</option>)}</>,assetId=>patch({assetId}))}{select(t.fit,n.fit,opts(['contain','cover','fill']),fit=>patch({fit:fit as typeof n.fit}))}</>}
 {n.type==='shape'&&select(t.shape,n.shape,opts(['rectangle','ellipse','line'],trans),shape=>patch({shape:shape as typeof n.shape}))}
 {n.type==='code'&&<>{select(t.code,n.format,opts(['qr','code128']),format=>patch({format:format as typeof n.format}))}{check(t.binding,n.binding,binding=>patch({binding,value:binding?'metadata.number':'MetaBase'}))}{n.binding?select(t.field,n.value,opts([...new Set([...STUDIO_FIELD_KEYS,n.value])]),value=>patch({value})):<label>{t.value}<input maxLength={256} value={n.value} onChange={e=>patch({value:e.target.value})}/></label>}</>}
 {n.type==='group'&&select(t.group,n.group,opts(['header','branding','party','metadata','summary','notes','signatures','footer']),group=>patch({group:group as typeof n.group}))}
 {n.type==='table'&&<>{select(t.target,n.target,opts([...new Set(['all','items','totals','invoices','quantities','transactions','amounts','status','movements','balances','summary','counts','invoice-settlement','invoice-adjustments','account-balances',n.target])]),target=>patch({target}))}{check(t.repeatHeader,n.repeatHeader,repeatHeader=>patch({repeatHeader}))}{check(t.stripes,n.stripes,stripes=>patch({stripes}))}<div className="ds-form-grid">{color(t.headerColor,n.headerColor,headerColor=>patch({headerColor}))}{color(t.headerTextColor,n.headerTextColor,headerTextColor=>patch({headerTextColor}))}</div><h4>{t.columns}</h4>{n.columns.map((c,i)=><div key={c.key} className="ds-column-row"><span>{c.key}</span>{number(t.weight,c.weight,.1,1000,.5,weight=>patch({columns:n.columns.map((x,j)=>i===j?{...x,weight}:x)}))}{select(t.align,c.align,opts(['start','center','end'],trans),align=>patch({columns:n.columns.map((x,j)=>i===j?{...x,align:align as StudioStyle['align']}:x)}))}<button type="button" className="ds-btn" aria-label={t.up} disabled={i===0} onClick={()=>{const a=[...n.columns];[a[i-1],a[i]]=[a[i]!,a[i-1]!];patch({columns:a})}}>↑</button><button type="button" className="ds-btn" aria-label={t.down} disabled={i===n.columns.length-1} onClick={()=>{const a=[...n.columns];[a[i],a[i+1]]=[a[i+1]!,a[i]!];patch({columns:a})}}>↓</button><button type="button" className="ds-btn" aria-label={t.remove} onClick={()=>patch({columns:n.columns.filter((_,j)=>i!==j)})}>×</button></div>)}<ColumnAdder t={t} used={n.columns.map(c=>c.key)} add={key=>patch({columns:[...n.columns,{key,weight:1,align:'start'}]})}/></>}
 <div className="ds-form-grid">{select(t.font,s.font,opts(STUDIO_FONTS),font=>style({font:font as StudioStyle['font']}))}{number(t.size,s.size,6,72,1,size=>style({size}))}{color(t.color,s.color,color=>style({color}))}{color(t.background,s.background==='transparent'?'#ffffff':s.background,background=>style({background}))}{color(t.borderColor,s.borderColor,borderColor=>style({borderColor}))}{number(t.border,s.border,0,3,.1,border=>style({border}))}{number(t.radius,s.radius,0,15,.5,radius=>style({radius}))}{number(t.padding,s.padding,0,8,.5,padding=>style({padding}))}{select(t.align,s.align,opts(['start','center','end'],trans),align=>style({align:align as StudioStyle['align']}))}{n.type!=='field'&&n.type!=='group'&&n.type!=='table'&&number(t.opacity,s.opacity,0,100,1,opacity=>style({opacity}))}</div>{check(t.transparent,s.background==='transparent',v=>style({background:v?'transparent':'#FFFFFF'}))}{check(t.bold,s.bold,bold=>style({bold}))}{check(t.italic,s.italic,italic=>style({italic}))}
 {check(t.underline,s.underline??false,underline=>style({underline}))}
 <div className="ds-form-grid">
 {number(t.lineHeight,s.lineHeight??1.45,.8,3,.05,lineHeight=>style({lineHeight}))}
 {number(t.letterSpacing,s.letterSpacing??0,-1,5,.1,letterSpacing=>style({letterSpacing}))}
 {select(t.borderStyle,s.borderStyle??'solid',opts(['solid','dashed','dotted','double'],trans),borderStyle=>style({borderStyle:borderStyle as NonNullable<StudioStyle['borderStyle']>}))}
 {'rect' in n&&select(t.verticalAlign,s.verticalAlign??'middle',opts(['top','middle','bottom'],trans),verticalAlign=>style({verticalAlign:verticalAlign as NonNullable<StudioStyle['verticalAlign']>}))}
 {h.section.kind==='flow'&&number(t.widthPercent,s.widthPercent??100,10,100,1,widthPercent=>style({widthPercent}))}
 {h.section.kind==='flow'&&select(t.placement,s.placement??'start',opts(['start','center','end'],trans),placement=>style({placement:placement as NonNullable<StudioStyle['placement']>}))}
 </div>
 {n.type==='image'&&<>{check(t.flipX,s.flipX??false,flipX=>style({flipX}))}{check(t.flipY,s.flipY??false,flipY=>style({flipY}))}</>}
 </fieldset>
}
function ColumnAdder({t,used,add}:{t:StudioText;used:readonly string[];add:(key:string)=>void}){
 return <form className="ds-inline" onSubmit={e=>{e.preventDefault();const input=e.currentTarget.elements.namedItem('column') as HTMLInputElement;const key=input.value.trim();if(/^[a-z][a-z0-9-]{0,39}$/.test(key)&&!used.includes(key)&&used.length<20){add(key);input.value=''}}}><input name="column" placeholder={t.columnKey} aria-label={t.columnKey} maxLength={40}/><button className="ds-btn" type="submit" disabled={used.length>=20}>{t.add}</button></form>
}
