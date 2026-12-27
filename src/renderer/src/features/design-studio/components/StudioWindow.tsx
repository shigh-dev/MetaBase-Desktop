import {useLayoutEffect,useRef,type ReactNode} from 'react'

/** Switch the same mounted editor between inline and native modal presentation. */
export default function StudioWindow({fullscreen,exitFullscreen,label,dir,children,className=''}:{fullscreen:boolean;exitFullscreen:()=>void;label:string;dir:'ltr'|'rtl';children:ReactNode;className?:string}){
 const ref=useRef<HTMLDialogElement>(null)
 useLayoutEffect(()=>{
  const el=ref.current;if(!el)return
  if(el.open)el.close()
  if(fullscreen)el.showModal()
  else el.show()
  return()=>{if(el.open)el.close()}
 },[fullscreen])
 return <dialog ref={ref} className={'design-studio ds-window '+className} data-fullscreen={fullscreen} dir={dir} aria-label={label} onCancel={e=>{e.preventDefault();if(fullscreen)exitFullscreen()}}>
  {children}
 </dialog>
}
