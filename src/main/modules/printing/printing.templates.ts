import { PROFESSIONAL_REPORT_V1, type PrintTemplate } from '../../../shared/contracts/printing/printing-template'
/** Only built-in, versioned templates for V1. No arbitrary CSS/HTML from the database. */
export function getPrintTemplate(id = PROFESSIONAL_REPORT_V1.id): PrintTemplate {
  if (id !== PROFESSIONAL_REPORT_V1.id) throw new Error('UNKNOWN_PRINT_TEMPLATE')
  return PROFESSIONAL_REPORT_V1
}
