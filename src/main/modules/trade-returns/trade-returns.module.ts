import {defineBackendModule} from '../../platform/modules/registry'
import {tradeReturnsOperations} from './trade-returns.rpc'
export default defineBackendModule({id:'trade-returns',operations:tradeReturnsOperations})
