import {useSearchParams,useLocation} from 'react-router'
import SalesReturnsWorkspace from '../sales-returns/SalesReturnsWorkspace'
import PurchaseReturnsPage from '../purchase-returns/pages/PurchaseReturnsPage'
import PaperReturnsWorkspace from './components/PaperReturnsWorkspace'
export default function ReturnsWorkspace(){
 const [params]=useSearchParams(),location=useLocation()
 const tab=params.get('tab')??(location.pathname==='/purchase-returns'?'purchase':'sales')
 return tab==='paper'?<PaperReturnsWorkspace/>:tab==='purchase'?<PurchaseReturnsPage/>:<SalesReturnsWorkspace/>
}
