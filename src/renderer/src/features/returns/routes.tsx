import {defineRendererFeature} from '../../app/router'
export default defineRendererFeature({id:'returns',routes:[{path:'/returns',access:'session',load:()=>import('./ReturnsWorkspace')}]})
