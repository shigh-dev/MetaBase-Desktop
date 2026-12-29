// src/main/modules/backup/backup.policy.ts

import { BackupError } from '../../../shared/contracts/backup/backup'
import type { BackupTable } from '../../../shared/contracts/backup/backup-manifest'
import { tableSchemaHash } from './backup.schema'
export type BackupPolicyMode = 'INCLUDE_CANDIDATE' | 'TRANSFORM_REQUIRED' | 'MIGRATION_METADATA'
// R05 four-migration baseline. Candidates are NOT final approval to export live data.
// Changes require a reviewed policy fingerprint; unknown columns never inherit trust.
const BASELINE: Readonly<Record<string,readonly [BackupPolicyMode,string]>> = Object.freeze({
  AccountingPeriod: ['INCLUDE_CANDIDATE', 'f6310f568cfe5995350840197830ae973c1ca3189eaab934b438d30aae13489d'],
  ApprovalDecision: ['INCLUDE_CANDIDATE', '256dfa6a0492cf3f11c0a5b5a125af074caffd41d0104f27ac7990f9cac18ccd'],
  ApprovalRequest: ['INCLUDE_CANDIDATE', '25ea47257f009992b84329a1c269a4ce212dc10a9b859377219c045831cf944c'],
  ApprovalStep: ['INCLUDE_CANDIDATE', '0ef97a7ccdad41cae8cb15419df05c9f0be51919192ccef2c52a865a600689ff'],
  Attachment: ['TRANSFORM_REQUIRED', '78cbdf40f2cfdf52dcab31f75b1c0f37534ddb499d4978dcc5ee4e640e5e1b1c'],
  AuditEvent: ['INCLUDE_CANDIDATE', '1c4d80d2f000ba644f7b928d30f79fb46f099565f5c53145a7f727c62bc40ec4'],
  AuthChallenge: ['TRANSFORM_REQUIRED', 'f24c9c3597e44039d4b6402760e2e507ebc4d097b49e6c5dafc33bdff5043084'],
  BackgroundJob: ['TRANSFORM_REQUIRED', 'aab8ddd9c7f2f63d2b046f91ed1f1d0bb04f4872e8d783389453f5543c460e75'],
  BackupManifest: ['TRANSFORM_REQUIRED', '0dcfe2b5bfcb57e8307978e7041b8b6591787ff38bd076aebf1f1fb4e5ec4233'],
  BankAccount: ['TRANSFORM_REQUIRED', 'c75667780ffe4921af102f39cf71ec110f66d333d07d320dfa35c01aa890faea'],
  Branch: ['INCLUDE_CANDIDATE', '31a3416764672ff2ec580d572d656141de5b24363a1d3a50ca19e90adfd1e325'],
  BranchGroup: ['INCLUDE_CANDIDATE', '16264ed7fec6b195b86ec5d4001d9c8ed3f3d63d6e30c3c4e1d63000eac525e9'],
  BranchPrice: ['INCLUDE_CANDIDATE', '0231779894615ad74cfea74f5ac56dbd8888e83c4b4b84a73d3dc891bee5253c'],
  BranchProfile: ['TRANSFORM_REQUIRED', 'd9b3fd33aec3a0f6408eb1fb3038f6ac5087d39fe41a73aa6632aa5b0cfe3361'],
  BranchSettings: ['INCLUDE_CANDIDATE', 'f6052e6061124f05085175b0f7aed16ea2f166dbfa55dbe47fb6a1006a03c740'],
  Brand: ['INCLUDE_CANDIDATE', 'd3be25b02ec06e4b50f180a6c80c6555f096a5f5bf9816091de1c17dae2a4851'],
  BusinessAddress: ['INCLUDE_CANDIDATE', 'c583a2ef6799b6a680ef3bd8dfa20d138363a1ff2ea1099a50aab27a82b943a1'],
  BusinessBranding: ['INCLUDE_CANDIDATE', '259e31fe385cf486f51bd4a877a053850add9e4702c7f48e3d9cee2b06f8feff'],
  BusinessContact: ['INCLUDE_CANDIDATE', 'fc080765a079cf0c491838e6313ecc68b4d239621888676eed19d5b6392968d7'],
  BusinessProfile: ['TRANSFORM_REQUIRED', 'aa54c13774110e7c353bfc5db448851e4535745fef258881b7c602f972fb0900'],
  BusinessSocialLink: ['INCLUDE_CANDIDATE', '8481ff6ecd374a21ce6246ccfedaafa887f2555e680f353ed510ed2b1733c8e8'],
  CashDrawerMovement: ['INCLUDE_CANDIDATE', 'a16d80648316487363629056bbbff74df3f9b082777eaeacec2bc01a429c9b28'],
  Category: ['INCLUDE_CANDIDATE', '124ab605d55813e5ba0d45150d1e7da361cd986ecbe09dcc9f893d66305c3379'],
  CredentialEvent: ['TRANSFORM_REQUIRED', 'dec2800f99876e4579c23aa940a2029cc69a93925922a7352d20976b8c147a01'],
  Currency: ['INCLUDE_CANDIDATE', '1cc087a1dda143bb671377ca5ec311dfd031da21dc915ff76a5cd31c0a6021e2'],
  CustomFieldDefinition: ['INCLUDE_CANDIDATE', '5bd10c236209cbf49662ce42b58225815c8cb28625be60047c074f7cd20fde98'],
  CustomFieldOption: ['INCLUDE_CANDIDATE', '2c79f7b01bb1ccff012016cfa149b515b10c4912f03b79a202fc04729390c5ae'],
  CustomFieldValue: ['INCLUDE_CANDIDATE', '383e70a7998716abfdeb58d3972348dff2ea5fb40a57b295cf15f47adada99e0'],
  DeliveryNote: ['INCLUDE_CANDIDATE', '9d99c20604e20d64260d87b4d218444f241a38b58496b803d4c6499fb9af632e'],
  DeliveryNoteLine: ['INCLUDE_CANDIDATE', '403a2b0ab9287ed3357922b04251ae082c062a80eb00e1b003daddf8e25a2093'],
  Device: ['TRANSFORM_REQUIRED', '731c8bf7263dada6e865c2e96f86df9a72293d82f647a0421185b719d1746c6d'],
  DeviceCredential: ['TRANSFORM_REQUIRED', 'ddab543366fef0911e66fc175f0676b3ba3772e96710c22aa9836573135c6ece'],
  DeviceRevocation: ['TRANSFORM_REQUIRED', '2bfc5654a4660c1add9c35835c801007a507aa442de7e673adabbcba47860a15'],
  DiscountRule: ['INCLUDE_CANDIDATE', '3fecfc2272ce479f0882166a5362c3c73bfdfc0d4504badf2bab50c9172f3cd7'],
  DocumentAttachment: ['TRANSFORM_REQUIRED', 'a5a6339927bd2b71ec6ad3e50430d80b9e3ace7e1de6bb10213112ff4d19b0b7'],
  DocumentPrintHistory: ['TRANSFORM_REQUIRED', '4140b724b92638344d768ecdd287bf79be30f4a0999b9e2bc27007bf0b0efbb7'],
  DocumentSequence: ['INCLUDE_CANDIDATE', 'a0c13d6245ae696d35d231efbd38a1dee829e2d3272bc2d69ff901493ad317e0'],
  DocumentTemplate: ['TRANSFORM_REQUIRED', 'a7e30dfc0e2d4c9f36151230a73335da7265cb3b217ee3d19692b9dc0d840549'],
  Employee: ['INCLUDE_CANDIDATE', 'cbe6990288e710132863ed24100e97264a2b8d74d56aa4101bc8027a65942e82'],
  Employment: ['INCLUDE_CANDIDATE', 'b4c1214e7a4bf2f695541486653e28fcdeb0fb0e83332b9a3752ec896abf046f'],
  EnrollmentInvitation: ['TRANSFORM_REQUIRED', '256bc2e977d424b92cdb9933d17036e06abd00d9fdfdca1bdaa7742398346d68'],
  EnrollmentRequest: ['TRANSFORM_REQUIRED', '3dd3ebc107d0ecff3e977a281c03d18bc88c43f032964851e5950e1e63dd7551'],
  ExchangeRate: ['INCLUDE_CANDIDATE', 'f91a27beaa0645b20867112898c34a742a171ac1134ab0ddf9d88943bf0ba355'],
  Expense: ['INCLUDE_CANDIDATE', '0a36672b01141057463f49af6d4a77f3f377b248855f92402b5816b959579244'],
  ExpenseCategory: ['INCLUDE_CANDIDATE', 'c397bb5a2a6d78782b3679685c16766e3d1be1dd79f627d009eb8940c382462a'],
  ExpenseLine: ['INCLUDE_CANDIDATE', '0551ba6da6a2d6c309c4cd1b9f76dfcab63434d2e909970aaf96698dac609d51'],
  FieldChangeEvent: ['INCLUDE_CANDIDATE', 'd4561909547fdcfa4ad5a621a798992e7a3aa3b13822d8e9285e755fac365a26'],
  FiscalYear: ['INCLUDE_CANDIDATE', 'fea556feaea1a86bc2e6fb20eccaf017845f2fa41d0ed8edd666db95f81bf556'],
  GoodsReceipt: ['INCLUDE_CANDIDATE', '3f6b7f8c40eecb9c171aa55073b06c9fffc77b290159905531bb681438381489'],
  GoodsReceiptLine: ['INCLUDE_CANDIDATE', '9bb783d0552cac08d0296eb9abee34a0d3864d91a1db3d9e11bfeb7af9d53d75'],
  JobAttempt: ['TRANSFORM_REQUIRED', 'b643cec316cbc0629cb8cf456a0d8d2242749fecdabf6a9549f0deee64491903'],
  JournalEntry: ['INCLUDE_CANDIDATE', 'bc723224b9b0a94dda3e1de7e7e446107910dc3e624ebbc1369705d025f067af'],
  JournalLine: ['INCLUDE_CANDIDATE', '3d33f85a1f0df8f8911721965d41821967f03e3376e0a710a1d86ee180bd2546'],
  LedgerAccount: ['INCLUDE_CANDIDATE', '1387fc72e4f6f55af4517c354c1c27f192534d81392a5d38fdcf19b0b813e538'],
  LegalEntity: ['INCLUDE_CANDIDATE', '8a1bf2af2a329b12fdc34c8e6d0b6e28dac91792dcc156f8ffbe77c8fb3e89ad'],
  LegalEntitySettings: ['INCLUDE_CANDIDATE', '1a2c4050d14720fb37972389e493e41c6bf4f8c1adba76478c37972e42f96422'],
  MediaAsset: ['TRANSFORM_REQUIRED', '00470b02db24b226d36ef4353108dfe221c0482a1d2c5307f54287e41984d454'],
  MediaStorageLocation: ['TRANSFORM_REQUIRED', '8dd0a250b5818302230162738589bb9bdedbe99a12090e6afef089c4d41a775c'],
  MediaVariant: ['TRANSFORM_REQUIRED', '88265ad09402a1ff4066f6d8da4293e8bdf32c83decdfddc1fa3cc192b57a292'],
  Notification: ['TRANSFORM_REQUIRED', '99644cf08e48b4552fbc23f42db001550344f6d04d6bd7434b96b8853ca4e8d7'],
  NotificationDeliveryAttempt: ['TRANSFORM_REQUIRED', '9fe0673866135e7254763a6e57c243ca9770a251fcf148ab922f523930efec63'],
  NotificationPreference: ['INCLUDE_CANDIDATE', 'aaee2b608b9fbe33fc4621656bcb54704c8f865bfff0e778714f4e15d91bb3b3'],
  NotificationRecipient: ['INCLUDE_CANDIDATE', 'fdbb1181fca43f243b8a8e6d7561962960c0690e719795894458d4f8f403a5ae'],
  Party: ['INCLUDE_CANDIDATE', 'f661f1b00eaa7d91d9eb8e9d299aa2c5aa4ee0a05b556ef97c559bcafcef29ca'],
  PartyAccount: ['INCLUDE_CANDIDATE', 'cff1e558c8f34e8dba0577f12629c50ad3271c6618365305606a50478c1e1874'],
  PartyAddress: ['INCLUDE_CANDIDATE', 'abd4ec8874b4d4db9b17ba3391ce444b4082f01068621fac960963db64ffdd54'],
  PartyBalanceSnapshot: ['INCLUDE_CANDIDATE', '4c18de2eeb3d1187922bbc376dece69a0da8497e7ccb637e7dc670cb785f2f4d'],
  PartyContact: ['INCLUDE_CANDIDATE', '28436184bb72a30b95590fea5741c3e782fbdff004691992c9bc37bf73eb119c'],
  PartyCreditTerm: ['INCLUDE_CANDIDATE', '8a2ca6924d193cab7d4b6a76f6ff8a17faf1b7d1234f3c1968b9fb3dd12e775b'],
  LegacyTradeEvidence: ['INCLUDE_CANDIDATE', 'd392f220d0ccb0d0fef76a71695cb92da55987d56cbff1e36ace270725dfc720'],
  LegacyTradeReturn: ['INCLUDE_CANDIDATE', '4bd9b2425beee589bd9e710b598f0e0d455c487ec102f834d1ff22c9050254b0'],
  LegacyTradeReturnCorrection: ['INCLUDE_CANDIDATE', '9a5ed2721690ce8623c4d652b79db8673700f8e6f5d71b85811df0558dc6dbf3'],
  PartyEvidence: ['INCLUDE_CANDIDATE', 'b06093663660946ef4c8c0d063701356c5bb42f3a9b81bbec876587828cfdc57'],
  PartyOpening: ['INCLUDE_CANDIDATE', 'fbaa31c0d0d47d1a04914a6ae24a8ebd90d9df521fd903183d37c3b32e5754b8'],
  PartyRelationship: ['INCLUDE_CANDIDATE', 'f43f46471048ad76ed58fd9e7f8a32d19973a349b81c077fdb198a71a123be51'],
  PartyRole: ['INCLUDE_CANDIDATE', 'f2e6c443ad0ecb02f58ea9f401347f20b31c1d854852e20a81ed62fae77af44c'],
  PartyStatementSnapshot: ['INCLUDE_CANDIDATE', 'e874db72cba8c2980e8cf641f50af03d3216427f7cc7f36d24d36737d71b535b'],
  Payment: ['INCLUDE_CANDIDATE', 'ca79178b5cf92c27a01c05594a1de027e134840ea53a1586a15ff0312ba7c79b'],
  PaymentAllocation: ['INCLUDE_CANDIDATE', '760b381abcda33b637192ac23d2a34399556abc3d9171572b54816003d2d13ad'],
  PaymentMethod: ['INCLUDE_CANDIDATE', '53a5b4767b0f2e4e6305f8190afa80af89d84f3827162ad62aa77c826ade3768'],
  Permission: ['INCLUDE_CANDIDATE', '3c22c4b4fc73ce853bf75b3abc47fe714ae4a649e70bee6df4377bc4151952d0'],
  PosSession: ['INCLUDE_CANDIDATE', 'b8adc157e28b3f27b5aaf2e0a23910877e1596cb75ad89fff9f7b0eb68b006c2'],
  PosSessionClose: ['INCLUDE_CANDIDATE', '35e39df8fd08bf197e341427429422df45fd6191bbcd3484ee19bd94418d63ff'],
  PosTerminal: ['TRANSFORM_REQUIRED', '7d7397917f5e3188ab9672b316cca6ee976ab40903fd8dfce95478069131d154'],
  PostingRule: ['INCLUDE_CANDIDATE', 'ad9564aa57825c0e018a898c13c8434287fb40de3657c38f6f5b32d81d7156b8'],
  PriceChange: ['INCLUDE_CANDIDATE', 'efa7992765ac0f661790df1b1702a7595a9be345a709e8eff2e03984828d32ea'],
  PriceList: ['INCLUDE_CANDIDATE', 'c0b9962884e9fb7dab12f88a93721d621e1095966f126fd1932e3e97b93cc807'],
  PriceListItem: ['INCLUDE_CANDIDATE', '2b1408b860e0cae9f44f6cc0fcf6b38b13d344d58d7cb39604fcbda84a0959c6'],
  PrintJob: ['TRANSFORM_REQUIRED', '05e151e47e2efe233f7d227098e1814bf8b4559990b027b6291de6430ff8152e'],
  Product: ['INCLUDE_CANDIDATE', 'c97817b9b61f26e66b1a266a517e5ce667a8ec8370bf60ea3c371724b94a549c'],
  ProductAttribute: ['INCLUDE_CANDIDATE', 'be932d83c640d890c53489edf12675b8f1592bfa8c8f93a65b2ac17b24c63482'],
  ProductAttributeValue: ['INCLUDE_CANDIDATE', '4b7e08dd6e9d326d4d8876eaec9e7f1059e796259a8158cd764e575cba612521'],
  ProductBarcode: ['INCLUDE_CANDIDATE', '979fd2251222d30fe426e24ce2ecd5b5cba8ad8bdf173387e0ab9129c241c273'],
  ProductUnit: ['INCLUDE_CANDIDATE', 'a418b3ce15f43d4e971c2e064f139d8bb290344e236ef0eef3fe7eb97b692682'],
  ProductVariant: ['INCLUDE_CANDIDATE', '36637a1998f4ebabe934134ec7b1a783a3c8262f6921b0dc6478c2a9f49ce202'],
  ProfilePrivacySetting: ['INCLUDE_CANDIDATE', '1ed02e65ebf43ca09e5afe9738aa92441f5b59a24c0caa9c31266c392bac1717'],
  PurchaseInvoice: ['INCLUDE_CANDIDATE', '48fcc3574ff8f797657232730c41a21b979f4d90ad8db2bfc9109227c1d79298'],
  PurchaseInvoiceLine: ['INCLUDE_CANDIDATE', 'badde5f25de319224fe7a576aec4e49417aaa5e61438478e7f6d835e2341348a'],
  PurchaseOrder: ['INCLUDE_CANDIDATE', 'c78f684bdb75f2ab79d12016dc24b6ffe81a95da042cfc1b00480fd8d9b75920'],
  PurchaseOrderLine: ['INCLUDE_CANDIDATE', '9c8f41714b5f21480219ae5f14ffa0d13df1df9d94c85c9e861e15a4caaaaf78'],
  PurchaseReturn: ['INCLUDE_CANDIDATE', 'a2e5e4303da7b30e481e2ae14fa777bbb83cc37e571ab67a59197e9c42a53370'],
  PurchaseReturnLine: ['INCLUDE_CANDIDATE', '0af09edf4951a6e6a72f7332721847519bc3a4b297a9193183c5c94a45b8e23f'],
  RecoveryCode: ['TRANSFORM_REQUIRED', 'df0e039e289948c8c03b5d745b562d37d9e826720a27269144f7b458853086fa'],
  Refund: ['INCLUDE_CANDIDATE', '3d90ffba9266fb64ce1873f632ee587a8860c458c3f17ec9302d34d406982661'],
  ReportExport: ['TRANSFORM_REQUIRED', '273db4c066d7aa09edf50dfe4407e0ff710c712fb2348cee2e7fc32ed16586dc'],
  ReportSchedule: ['INCLUDE_CANDIDATE', '2b906ed9486f1f99f560c47e8e30630ba8e9d652ff966c271f5d38fe12fa5ac4'],
  ReportSnapshot: ['TRANSFORM_REQUIRED', '8943a4a0a01d7c649586daec04081f2480456c6eecb90b43446bb2bc3965b853'],
  RestoreOperation: ['TRANSFORM_REQUIRED', '7f52ec251c27b0307f057b49f527ed48d4d9abfbddf5d1105690fe229ff20d8e'],
  Role: ['INCLUDE_CANDIDATE', 'f74f7f2e2d54061a538ef2a38f9e5e7420d69c8c4605649de4b7fe2dc11b4e1f'],
  RoleAssignment: ['INCLUDE_CANDIDATE', '1a4f325d7a526fe587c25bc61cd3e12fa7bf538e2413852f43c404617da820cf'],
  RolePermission: ['INCLUDE_CANDIDATE', 'efca2b529261727f912b5c8bde04350b6cc2f0969b4439319c8dc2502c423ac4'],
  SalesInvoice: ['INCLUDE_CANDIDATE', '53edc75290b7345aaebfb682547912c66ff96abc4b30aef66a69145b9903d5c7'],
  SalesInvoiceCurrencyTotal: ['INCLUDE_CANDIDATE', 'dc57619c526e3e255e72542cd61a90367f2f464b2739a6896acec4a789db5975'],
  SalesInvoiceLine: ['INCLUDE_CANDIDATE', '9ac1a6cbdc949603e30c7cc90c694b3ddc81907c262d82bc37eaec3086974bb5'],
  SalesOrder: ['INCLUDE_CANDIDATE', '99039223ab330de0864dd9af8ec78fdecaa4e09770890ac7dc20afb5d3092cab'],
  SalesOrderLine: ['INCLUDE_CANDIDATE', '6cd1b244c2cc098df0cb9be943457d60194bd3fc0c91bf816d6595faba9a9301'],
  SalesReturn: ['INCLUDE_CANDIDATE', '6d3c6248ede691adbc9dee5380b6c1b13d1b7759159fac344643c357d3906d4f'],
  SalesReturnLine: ['INCLUDE_CANDIDATE', '5193b259ac47a007d1acf0faf184772101446dd1d9239077548c154f9a5cc028'],
  SavedReport: ['INCLUDE_CANDIDATE', '3a84f4b8b41909194d6198d903d3173df07192c811305b6a96ee37a33e23bb03'],
  SecurityEvent: ['TRANSFORM_REQUIRED', 'c9a91b6277b62f646d6d15d062b51acb0c52937fbe71a3e8ad120e196505addc'],
  SerialNumber: ['INCLUDE_CANDIDATE', '906e42968de5813aeec9bc960c0b7039932a1cd3ac061e15a1460374dad49360'],
  StockAdjustment: ['INCLUDE_CANDIDATE', '2c2a389c8321fca137d4fa38506946b682bfa75820e1420fe131fbcd3c87ee7f'],
  StockAllocation: ['INCLUDE_CANDIDATE', '6c67fc0cc44587365b4606f6bfb2e5958b8c23f90ab1df21ae24203e02474d7d'],
  StockBalance: ['INCLUDE_CANDIDATE', '42ccb6378e1221e4b775851550aac965a1b5ac0ec22c8d3d80a45ea4b8968767'],
  StockCount: ['INCLUDE_CANDIDATE', '57a2ae44a6b3be1a1567f37c4086a9928a1e2bf8842f424f18a0674de677bad2'],
  StockCountLine: ['INCLUDE_CANDIDATE', '8b2013fdc676bc93394e4ba66b1d4a041c0a4691cb4e361766af8d1c7e207ea3'],
  StockLot: ['INCLUDE_CANDIDATE', '808842af34a1e6bfcd25e263f3c74f8011fed0b42b6a5a9a1d87679e42091e46'],
  StockMovement: ['INCLUDE_CANDIDATE', 'a231abe2ff4d119274855d7f86aece9585820161d3697262f8eb2827976f7396'],
  StockReservation: ['INCLUDE_CANDIDATE', '20ba675f0cddd5ebcb5cc9c5dd63cf8766da445f8fd9a0e959fe5e31be6d3844'],
  StockTransfer: ['INCLUDE_CANDIDATE', '4ddadaaded978fd960da603ebeee77be2bf02bc810beb3129dd796f02b58f0d3'],
  StockTransferLine: ['INCLUDE_CANDIDATE', '2d3ad0ab1757dd5fa2f444bd25c1b4ea041ad661d0dee5126b713d760b54542b'],
  StockTransferReceipt: ['INCLUDE_CANDIDATE', 'c5dfb787a6069d400f89344ff6791c211e4003d9de5ad7aa517a4953e29bf887'],
  StockTransferShipment: ['INCLUDE_CANDIDATE', '9b491d64a6f494643d5ea5543f2f32edc1878192853a4564541b7258fdc8d6d1'],
  StorageBin: ['INCLUDE_CANDIDATE', '0f68c4c846d3240181d094e311c91e51e7e224816328579c52ae3ed91429dd5d'],
  StorageLocation: ['INCLUDE_CANDIDATE', 'e4be39a74394ff5e1c81801b6ae35f7232112c513646d0c67a8c5c0302b3fc71'],
  SyncBatch: ['TRANSFORM_REQUIRED', '9a372bf2431d0b7fe7ed7e72c4c97f720127a4d694b07bc69702a413c3876bd0'],
  SyncCheckpoint: ['TRANSFORM_REQUIRED', '3e4c52109dc9bda5583383c3678ae2f3a5870a77506b86d84055d9bf1f1fab6d'],
  SyncConflict: ['TRANSFORM_REQUIRED', 'dd99dabf15a588d53c55feb1201f96db12cc842cbd5c1c7fc1461c94811aff53'],
  SyncCursor: ['TRANSFORM_REQUIRED', 'f8074206542015aece7b4924adbfc60b9ae70ad007ce60628f0f7d44f67e7300'],
  SyncInbox: ['TRANSFORM_REQUIRED', 'b64d552a69c0d000a95ef00e487024a2e8db27b47fc6336ac2d5b8fa3a9e8270'],
  SyncOutbox: ['TRANSFORM_REQUIRED', '60f7fc8d4d780f5e96f122c3abc6f6935cf6c5bca56e6156e93756d1bf1c7c8d'],
  SyncPeer: ['TRANSFORM_REQUIRED', '0b01f3dc1f3887e00c37329bd3990247ac6dbb3a7aa412abc74a4627007782bf'],
  TaxCategory: ['INCLUDE_CANDIDATE', 'cee09b0301bb6202aeeef8c8788dd6c01d3f8096e37f16f8ee1051d784807aec'],
  TaxExemption: ['INCLUDE_CANDIDATE', 'eab52c0bb323132fb7509ba45503943a81bc723e262b12c98db90daa6882d753'],
  TaxRate: ['INCLUDE_CANDIDATE', '55f6cf7f2ef298f69601698beeeba506519352b94906d7979f15b6949fde706c'],
  TaxRule: ['INCLUDE_CANDIDATE', '753eff6784ea8d3f79dc7c3f1c1506afd6b49399864ad4e4c0e651d75d6138de'],
  Tenant: ['INCLUDE_CANDIDATE', 'ad281e89cceb133f0e3bc1a36fc98a68d56420f5f347538a31b445962c46978f'],
  TenantSettings: ['INCLUDE_CANDIDATE', '07739f0fb1ef6b5a25a24b349e3963f33c94ed29deb279292d2d908b590fc874'],
  TenantUnitVisibility: ['INCLUDE_CANDIDATE', '227b8246093eed863885b72d2bcb5d2718022532a29cc8480dc4d894c1dd30c6'],
  Unit: ['INCLUDE_CANDIDATE', '2d4c8a1fa58f5138e9409c58ae1c9123c695583d7bbd95957abc0d9540814cf4'],
  UnitConversion: ['INCLUDE_CANDIDATE', 'd1ca616bc6b1edad7226c67415d7d0bf2eda37bc3ffa7224f6861f201bb9da5b'],
  User: ['INCLUDE_CANDIDATE', '3047623edd208b17bd34bd3a6a8587addb1963eeade6fea058a246f3e56c88c4'],
  UserAddress: ['INCLUDE_CANDIDATE', '42f1adc291ccca892a87b7ce03c648feb94f3b12156d533ab078f06ac9fbaaba'],
  UserAuthenticator: ['TRANSFORM_REQUIRED', '1249b545d517d6c90b74b26dc9ad382bcc51a982e8d28b520db2a8e13d844b9a'],
  UserContactMethod: ['INCLUDE_CANDIDATE', '0723f4e03f8f667c6e191a788d431f5e969f6be6ae7ba4b9aa38685a964993bf'],
  UserCredential: ['INCLUDE_CANDIDATE', 'd9a91c0e1c3c518f98defda919c7b0d4b7d5057dc108fc6ce910f92888fe01be'],
  UserDashboardLayout: ['INCLUDE_CANDIDATE', '671773b297f27b07c465b274fa55b9bd592ca9a2fbfdd366d667ec0a95a4eb52'],
  UserMembership: ['INCLUDE_CANDIDATE', 'c58cff5cfa2f197ccb63261530ab015de026dce119d8c1a5c5a49a1c864d8681'],
  UserPreference: ['INCLUDE_CANDIDATE', 'c29fdefee081b2d6cd27b43827337f68051c7cc01ca23f65013715b12d1e2b99'],
  UserProfile: ['TRANSFORM_REQUIRED', '9fd7fe9d2be92a3faa469dbe2619676f75fa9ef0d6441097a79f78b0f4079617'],
  UserProfilePhotoHistory: ['TRANSFORM_REQUIRED', 'a0994f1959786c75c78de3ab4871e91b77feb4953ddadd1abcc85dbaccdbeb84'],
  UserSavedView: ['INCLUDE_CANDIDATE', '7410086faab7c2f2274a3a20ddeee3105152d7d7a972e990e8f264492c5d45b3'],
  UserSession: ['TRANSFORM_REQUIRED', 'c920501a4b8a7ca9c1c259304d6937eccbaeecc0dc136dfc413f550703c6dbe1'],
  UserSocialLink: ['INCLUDE_CANDIDATE', 'e49449e7d7270e591d547da220728c366b9305a3e9b5b901ec68d606b6d57e73'],
  Warehouse: ['INCLUDE_CANDIDATE', '5377c4a7a1be5a59654d100a7ec58633d15a9cd29db99cefd6eed96ace3bf0ce'],
  _prisma_migrations: ['MIGRATION_METADATA', '6e3d68b57424c3b1d74ed1c7e1046dc0563cb57f17586d8c75dbb8e995965103'],
})
// Only the exact reviewed fields and warehouse relation are approved.
// Older reviewed schemas still match BASELINE directly.
function isReviewedSchemaExtension(table: BackupTable, baselineHash: string): boolean {
  const snapshotFields = [
    { name: 'priceListIdSnapshot', type: 'TEXT', notNull: false },
    { name: 'priceSelectionMode', type: 'TEXT', notNull: false }
  ]
  const itemSnapshot = { name: 'priceListItemIdSnapshot', type: 'TEXT', notNull: false }
  const warehouseField = { name: 'warehouseId', type: 'TEXT', notNull: false }
  const orderLine = table.name === 'PurchaseOrderLine' || table.name === 'SalesOrderLine'
  const expected = table.name === 'PriceList'
    ? [{ name: 'customTypeName', type: 'TEXT', notNull: false }]
    : table.name === 'PurchaseInvoice'
    ? [{ name: 'laborFeeMinor', type: 'BIGINT', notNull: true }, { name: 'laborFeeCurrencyCode', type: 'TEXT', notNull: false }]
    : table.name === 'SalesInvoiceCurrencyTotal'
    ? [{ name: 'laborFeeMinor', type: 'BIGINT', notNull: true }]
    : table.name === 'PurchaseInvoiceLine'
    ? [...snapshotFields, itemSnapshot]
    : table.name === 'SalesInvoiceLine'
    ? snapshotFields
    : table.name === 'PurchaseOrderLine'
    ? [...snapshotFields, itemSnapshot, warehouseField]
    : table.name === 'SalesOrderLine'
    ? [...snapshotFields, warehouseField]
    : []

  if (!expected.length || !expected.every(field => {
    const matches = table.columns.filter(column => column.name === field.name)
    return matches.length === 1 && matches[0].type === field.type &&
      matches[0].notNull === field.notNull &&
      matches[0].primaryKey === 0 && matches[0].hidden === 0
  })) return false

  let foreignKeys = table.foreignKeys
  if (orderLine) {
    // The reviewed addition is precisely the optional warehouseId -> Warehouse.id
    // relation. Any extra, composite or altered relation remains untrusted.
    const warehouseKeys = foreignKeys.filter(f => f.from === 'warehouseId')
    if (warehouseKeys.length !== 1) return false
    const w = warehouseKeys[0]
    if (w.seq !== 0 || w.table !== 'Warehouse' || w.to !== 'id' ||
        w.onUpdate !== 'RESTRICT' || w.onDelete !== 'RESTRICT' ||
        w.match !== 'NONE' || foreignKeys.filter(f => f.id === w.id).length !== 1) return false

    // SQLite numbers foreign keys by declaration order. Removing one reviewed
    // key shifts later ids; preserve every other relation and its sequence.
    const ids = [...new Set(foreignKeys.map(f => f.id))].sort((a, b) => a - b)
    if (ids.some((id, i) => id !== i)) return false
    foreignKeys = foreignKeys.filter(f => f.id !== w.id)
      .map(f => ({ ...f, id: f.id > w.id ? f.id - 1 : f.id }))
  }

  return tableSchemaHash({
    ...table,
    columns: table.columns.filter(column => !expected.some(field => field.name === column.name)),
    foreignKeys
  }) === baselineHash
}
export function classifyTable(table: BackupTable): BackupPolicyMode {
  if (!Object.hasOwn(BASELINE, table.name)) {
  console.error('[Backup] Unclassified table:', {
    table: table.name,
    actualHash: tableSchemaHash(table),
    columns: table.columns,
    foreignKeys: table.foreignKeys
  })

  throw new BackupError('SCHEMA_UNCLASSIFIED')
}
  const [mode,hash] = BASELINE[table.name]
  const actualHash = tableSchemaHash(table)

  if (actualHash !== hash && !isReviewedSchemaExtension(table, hash)) {
    console.error('[Backup] Schema mismatch:', {
      table: table.name,
      expectedHash: hash,
      actualHash
    })

    throw new BackupError('SCHEMA_MISMATCH')
  }
  return mode
}
export function inspectPolicyCoverage(tables: readonly BackupTable[]): Readonly<Record<string,BackupPolicyMode>> {
  const result: Record<string,BackupPolicyMode> = Object.create(null)
  for (const t of tables) { if (Object.hasOwn(result,t.name)) throw new BackupError('SCHEMA_MISMATCH'); result[t.name]=classifyTable(t) }
  for (const name of Object.keys(BASELINE)) if (!Object.hasOwn(result,name)) throw new BackupError('SCHEMA_MISMATCH')
  return Object.freeze(result)
}
