import { defineRendererFeature } from '../../app/router'
export default defineRendererFeature({id:'design-studio',routes:[
 {path:'/design-studio',access:'session',load:()=>import('./DesignStudioPage')},
 {path:'/design-studio/reports',access:'session',load:()=>import('./DesignStudioReports')}
]})
