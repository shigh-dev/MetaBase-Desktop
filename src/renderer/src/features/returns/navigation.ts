import {ArrowLeftRight} from 'lucide-react'
import {defineNavigationFeature} from '../../app/navigation/types'
export default defineNavigationFeature({id:'returns',order:55,label:{fa:'برگشت‌ها',ps:'بېرته ستنول',en:'Returns'},icon:ArrowLeftRight,items:[{id:'returns-workspace',path:'/returns',label:{fa:'برگشت خرید و فروش',ps:'د پېرود او پلور بېرته ستنول',en:'Trade returns'},permission:{code:'sales-returns.drafts.view',scope:'BRANCH',anyOf:[{code:'purchase-returns.returns.view',scope:'BRANCH'}]}}]})
