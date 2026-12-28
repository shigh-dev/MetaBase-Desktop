export type StudioShortcut='delete'|'left'|'right'|'up'|'down'|'undo'|'redo'|'copy'|'paste'|'duplicate'|'all'|'save'|'saveAs'|'escape'
export function studioShortcut(e:KeyboardEvent):StudioShortcut|null{
 if(e.defaultPrevented||e.isComposing||e.altKey)return null
 const el=e.target as Element|null
 if(el?.closest?.('input,textarea,select,[contenteditable=true],[role=textbox]'))return null
 const mod=e.ctrlKey||e.metaKey,k=e.key.toLowerCase()
 if(mod){if(k==='z')return e.shiftKey?'redo':'undo';if(k==='y')return 'redo';if(k==='c')return 'copy';if(k==='v')return 'paste';if(k==='d')return 'duplicate';if(k==='a')return 'all';if(k==='s')return e.shiftKey?'saveAs':'save';return null}
 if(k==='delete'||k==='backspace')return 'delete'
 if(k==='arrowleft')return 'left';if(k==='arrowright')return 'right';if(k==='arrowup')return 'up';if(k==='arrowdown')return 'down';if(k==='escape')return 'escape'
 return null
}
export function bindStudioKeys(target:Document,handle:(action:StudioShortcut,step:number)=>boolean){
 const key=(e:KeyboardEvent)=>{const action=studioShortcut(e);if(action&&handle(action,e.shiftKey?5:1)){e.preventDefault();e.stopPropagation();e.stopImmediatePropagation()}}
 target.addEventListener('keydown',key,true);return()=>target.removeEventListener('keydown',key,true)
}
