import { isPrintSettings } from '../printing/printing-template'
import { STUDIO_FONTS, STUDIO_LIMITS as L, studioPageSize, type StudioAsset, type StudioAssetMeta, type StudioLayout, type StudioProject, type StudioStyle, type StudioNode } from './design-document'

export const studioId = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(v) && !['__proto__','constructor','prototype'].includes(v)
export const studioKey = (v: unknown): v is string => typeof v === 'string' && /^[a-z][a-z0-9-]{0,39}(?:\.[a-z0-9][a-z0-9-]{0,39}){0,3}$/.test(v)
export const studioObject = (v: unknown): v is Record<string,unknown> => !!v && typeof v === 'object' && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null)
export function studioExact(v: unknown, keys: readonly string[]): v is Record<string,unknown> {
  return studioObject(v) && Object.keys(v).length === keys.length && keys.every(k=>Object.hasOwn(v,k))
}
const num = (v: unknown,min:number,max:number):v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max && Math.abs(v*100-Math.round(v*100)) < 0.000001
const one = (v:unknown,values:readonly unknown[]) => values.includes(v)
const str = (v:unknown,max:number=L.text):v is string => typeof v==='string' && v.length<=max && !/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(v)
const color = (v:unknown,transparent=false) => typeof v==='string' && (/^#[a-fA-F0-9]{6}$/.test(v)||(transparent&&v==='transparent'))
export const studioBytes = (v:unknown):number => {try{return new TextEncoder().encode(JSON.stringify(v)).byteLength}catch{return Number.POSITIVE_INFINITY}}
const groups = ['header','party','metadata','summary','branding','notes','signatures','footer'] as const
export function isStudioStyle(v:unknown):v is StudioStyle {
  const required=['font','size','bold','italic','color','background','align','borderColor','border','radius','padding','opacity']
  const other=['underline','lineHeight','letterSpacing','verticalAlign','borderStyle','widthPercent','placement','flipX','flipY']
  return studioObject(v)&&required.every(k=>Object.hasOwn(v,k))&&Object.keys(v).every(k=>required.includes(k)||other.includes(k))&&
    one(v.font,STUDIO_FONTS)&&num(v.size,6,72)&&typeof v.bold==='boolean'&&typeof v.italic==='boolean'&&color(v.color)&&color(v.background,true)&&one(v.align,['start','center','end'])&&color(v.borderColor)&&num(v.border,0,3)&&num(v.radius,0,15)&&num(v.padding,0,8)&&num(v.opacity,0,100)&&
    (v.underline===undefined||typeof v.underline==='boolean')&&
    (v.lineHeight===undefined||num(v.lineHeight,.8,3))&&(v.letterSpacing===undefined||num(v.letterSpacing,-1,5))&&
    (v.verticalAlign===undefined||one(v.verticalAlign,['top','middle','bottom']))&&
    (v.borderStyle===undefined||one(v.borderStyle,['solid','dashed','dotted','double']))&&
    (v.widthPercent===undefined||num(v.widthPercent,10,100))&&(v.placement===undefined||one(v.placement,['start','center','end']))&&
    (v.flipX===undefined||typeof v.flipX==='boolean')&&(v.flipY===undefined||typeof v.flipY==='boolean')
}
function validNode(v:unknown,canvas:boolean):v is StudioNode {
  if(!studioObject(v)||!studioId(v.id)||!isStudioStyle(v.style))return false
  const base=['id','style','type',...(canvas?['rect','rotation','locked']:[])]
  const exact=(keys:string[])=>studioExact(v,[...base,...keys])
  switch(v.type){
    case 'text': return exact(['text'])&&str(v.text)
    case 'field': return exact(['key','label'])&&studioKey(v.key)&&typeof v.label==='boolean'&&v.style.opacity===100
    case 'image': return exact(['assetId','fit'])&&(v.assetId==='branding-logo'||studioId(v.assetId))&&one(v.fit,['contain','cover','fill'])
    case 'shape': return exact(['shape'])&&one(v.shape,['rectangle','ellipse','line'])
    case 'code': return exact(['format','value','binding'])&&one(v.format,['qr','code128'])&&str(v.value,256)&&typeof v.binding==='boolean'&&(!v.binding||studioKey(v.value))
    case 'group': return !canvas&&exact(['group'])&&one(v.group,groups)&&v.style.opacity===100
    case 'table': {
      if(canvas||!exact(['target','columns','repeatHeader','stripes','headerColor','headerTextColor'])||!studioKey(v.target)||!Array.isArray(v.columns)||v.columns.length>20||typeof v.repeatHeader!=='boolean'||typeof v.stripes!=='boolean'||!color(v.headerColor)||!color(v.headerTextColor)||v.style.opacity!==100)return false
      const seen=new Set<string>()
      return v.columns.every(c=>studioExact(c,['key','weight','align'])&&studioKey(c.key)&&!seen.has(c.key)&&!!seen.add(c.key)&&num(c.weight,0.1,1000)&&one(c.align,['start','center','end']))
    }
    default:return false
  }
}
export function isStudioLayout(v:unknown):v is StudioLayout {
  if(!studioExact(v,['version','settings','margins','sections','watermark'])||v.version!==1||!isPrintSettings(v.settings)||!studioExact(v.margins,['top','right','bottom','left'])||!Array.isArray(v.sections)||v.sections.length===0||v.sections.length>L.sections)return false
  const margins=v.margins
  if(![margins.top,margins.right,margins.bottom,margins.left].every(x=>num(x,2,35)))return false
  const page=studioPageSize(v.settings),width=page.width-Number(margins.left)-Number(margins.right),height=page.height-Number(margins.top)-Number(margins.bottom)
  if(width<30||height<35)return false
  const ids=new Set<string>();let count=0
  const use=(id:unknown)=>studioId(id)&&!ids.has(id)&&!!ids.add(id)
  for(const s of v.sections){
    if(!studioObject(s)||!use(s.id))return false
    if(s.kind==='canvas'){
      if(!studioExact(s,['id','kind','height','nodes'])||!num(s.height,2,height)||!Array.isArray(s.nodes)||s.nodes.length>40)return false
      for(const n of s.nodes){
        if(!studioObject(n)||!validNode(n,true)||!use(n.id)||!studioExact(n.rect,['x','y','width','height'])||!num(n.rotation,-180,180)||typeof n.locked!=='boolean')return false
        const r=n.rect
        if(!num(r.width,1,width)||!num(r.height,1,s.height)||!num(r.x,0,width)||!num(r.y,0,s.height)||r.x+r.width>width+0.001||r.y+r.height>s.height+0.001)return false
        if(++count>L.nodes)return false
      }
    }else if(s.kind==='flow'){
      if(!studioExact(s,['id','kind','gap','node'])||!num(s.gap,0,15)||!validNode(s.node,false)||!use(s.node.id)||!['text','field','group','table'].includes(s.node.type)||++count>L.nodes)return false
    }else return false
  }
  if(v.watermark!==null){
    const w=v.watermark
    if(!studioExact(w,['mode','value','opacity','rotation','width','height','x','y','color','font','repeat'])||!one(w.mode,['text','image'])||!str(w.value,200)||!w.value||!num(w.opacity,0,45)||!num(w.rotation,-180,180)||!num(w.width,1,width)||!num(w.height,1,height)||!num(w.x,0,width)||!num(w.y,0,height)||w.x+w.width>width+0.001||w.y+w.height>height+0.001||!color(w.color)||!one(w.font,STUDIO_FONTS)||!one(w.repeat,['all','first'])||(w.mode==='image'&&!studioId(w.value)))return false
  }
  return studioBytes(v)<=L.layoutBytes
}
export function isStudioAssetMeta(v:unknown):v is StudioAssetMeta {
  return studioExact(v,['id','mime','width','height','chars'])&&studioId(v.id)&&v.id!=='branding-logo'&&one(v.mime,['image/png','image/jpeg'])&&num(v.width,1,8000)&&num(v.height,1,8000)&&Number.isInteger(v.width)&&Number.isInteger(v.height)&&Number(v.width)*Number(v.height)<=L.imagePixels&&num(v.chars,32,L.assetChars)&&Number.isInteger(v.chars)
}
export function isStudioAsset(v:unknown):v is StudioAsset {
  if(!studioExact(v,['id','mime','width','height','chars','dataUrl']))return false
  const {dataUrl,...m}=v
  return isStudioAssetMeta(m)&&typeof dataUrl==='string'&&dataUrl.length===m.chars&&dataUrl.startsWith('data:'+m.mime+';base64,')&&/^[A-Za-z0-9+/]+={0,2}$/.test(dataUrl.slice(dataUrl.indexOf(',')+1))&&dataUrl.slice(dataUrl.indexOf(',')+1).length%4===0
}
export function studioReferencedAssets(layout:StudioLayout):Set<string> {
  const ids=new Set<string>()
  for(const s of layout.sections)if(s.kind==='canvas')for(const n of s.nodes)if(n.type==='image'&&n.assetId!=='branding-logo')ids.add(n.assetId)
  if(layout.watermark?.mode==='image')ids.add(layout.watermark.value)
  return ids
}
export function isStudioProject(v:unknown):v is StudioProject {
  if(!studioExact(v,['layout','assets'])||!isStudioLayout(v.layout)||!Array.isArray(v.assets)||v.assets.length>L.images)return false
  const ids=new Set<string>();let chars=0
  for(const a of v.assets){if(!isStudioAsset(a)||ids.has(a.id)||(chars+=a.chars)>L.assetChars)return false;ids.add(a.id)}
  return [...studioReferencedAssets(v.layout)].every(id=>ids.has(id))&&studioBytes(v)<=L.projectBytes
}
