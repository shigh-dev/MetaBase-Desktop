import { PROFESSIONAL_REPORT_V1, type PrintTemplate } from '../../../shared/contracts/printing/printing-template'
/** Legacy built-in lookup remains available to existing consumers. */
export function getPrintTemplate(id = PROFESSIONAL_REPORT_V1.id): PrintTemplate {
  if (id !== PROFESSIONAL_REPORT_V1.id) throw new Error('UNKNOWN_PRINT_TEMPLATE')
  return PROFESSIONAL_REPORT_V1
}

export async function resolvePrintingTemplate(...args:Parameters<typeof import("../design-studio/design-studio.template").resolveStudioTemplate>){
  const {resolveStudioTemplate}=await import("../design-studio/design-studio.template")
  return resolveStudioTemplate(...args)
}
