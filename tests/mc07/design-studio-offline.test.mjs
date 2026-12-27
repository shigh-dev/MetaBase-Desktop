import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import path from 'node:path'
import {load,root,scope,id3} from './support.mjs'
const d=await load('design-studio/design-defaults.ts'),s=await load('design-studio/design-studio.ts'),v=await load('design-studio/design-validation.ts')
const read=p=>readFileSync(path.join(root,p),'utf8')
test('GrapesJS is pinned and designer uses local imports, no remote styling or executable project data',()=>{
 const pkg=JSON.parse(read('package.json'));assert.equal(pkg.dependencies.grapesjs,'0.23.9')
 const editor=read('src/renderer/src/features/design-studio/editor/grapes-editor.ts')
 assert.match(editor,/from 'grapesjs'/);assert.match(editor,/storageManager:false/);assert.match(editor,/allowScripts:false/);assert.match(editor,/scripts:\[\]/);assert.match(editor,/styles:\[\]/);assert(!/https?:\/\//.test(editor))
 const layout=d.defaultStudioLayout();layout.sections[0].nodes[0].assetId='https://external.invalid/logo.png';assert(!v.isStudioLayout(layout))
})
test('studio binary read contract cannot request paths, URLs, other fields or mismatched preview branches',()=>{
 assert(s.isStudioBinary({...scope,kind:'pdf',handle:'handle1'}))
 assert(!s.isStudioBinary({...scope,kind:'pdf',handle:'../file'}))
 assert(!s.isStudioBinary({...scope,kind:'pdf',handle:'handle1',path:'C:/secret'}))
 const q={...scope,documentType:'sales.invoice',layout:d.defaultStudioLayout(),assetHandles:[],source:{...scope,documentType:'sales.invoice',documentId:id3}}
 assert(s.isStudioPreview(q));assert(!s.isStudioPreview({...q,source:{...q.source,branchId:id3}}));assert(!s.isStudioPreview({...q,html:'<script>bad()</script>'}))
})
