import type { PDFDocumentProxy } from 'pdfjs-dist'
import PdfPage from './PdfPage'
export default function PdfViewer({doc,page,zoom,onFailure,onReady}:{doc:PDFDocumentProxy;page:number;zoom:number;onFailure:()=>void;onReady:()=>void}){
  return <div className="flex min-h-0 flex-1 overflow-auto bg-surface-secondary p-4" dir="ltr"><div className="m-auto shrink-0"><PdfPage key={`${page}:${zoom}`} doc={doc} page={page} zoom={zoom} onFailure={onFailure} onReady={onReady}/></div></div>
}
