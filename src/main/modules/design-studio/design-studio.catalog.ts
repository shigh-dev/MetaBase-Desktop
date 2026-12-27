import { STUDIO_CATALOG,STUDIO_FIELD_KEYS } from '../../../shared/contracts/design-studio/design-catalog'
import { STUDIO_LIMITS,STUDIO_FONTS,STUDIO_PAPERS } from '../../../shared/contracts/design-studio/design-document'
import { listPrintProviders } from '../printing/printing.providers'
export function studioCatalog(){
  const available=new Set(listPrintProviders())
  return {sources:STUDIO_CATALOG.filter(x=>available.has(x.type)),fields:STUDIO_FIELD_KEYS,fonts:STUDIO_FONTS,papers:STUDIO_PAPERS,limits:STUDIO_LIMITS}
}
