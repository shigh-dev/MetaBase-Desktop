import {Type,Database,Image,Square,ScanLine,Layers,Table,PanelTop,Circle,Minus,Barcode,LayoutTemplate} from 'lucide-react'
import type {BlockKind} from '../editor/design-commands'
import type {StudioText} from '../../../i18n/design-studio/en'
const blocks=[['text',Type],['field',Database],['image',Image],['rectangle',Square],['ellipse',Circle],['line',Minus],['qr',ScanLine],['code128',Barcode],['header',LayoutTemplate],['group',Layers],['table',Table],['band',PanelTop]] as const
export default function StudioBlocks({t,disabled,add}:{t:StudioText;disabled:boolean;add:(kind:BlockKind)=>void}){
 return <section className="ds-panel"><div className="ds-block-grid">{blocks.map(([kind,Icon])=><button className="ds-block" key={kind} type="button" disabled={disabled} onClick={()=>add(kind)}><Icon size={20}/><span>{t[kind]}</span></button>)}</div></section>
}
