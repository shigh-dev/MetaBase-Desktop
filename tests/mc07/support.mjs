import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {stripTypeScriptTypes} from 'node:module';import {fileURLToPath,pathToFileURL} from 'node:url';
export const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..')
const src=path.join(root,'src/shared/contracts'),out=fs.mkdtempSync(path.join(os.tmpdir(),'mc07-contract-'))
process.on('exit',()=>fs.rmSync(out,{recursive:true,force:true}))
export function load(rel){
 function transform(r){const dest=path.join(out,r.replace(/\.ts$/,'.mjs'));if(fs.existsSync(dest))return;fs.mkdirSync(path.dirname(dest),{recursive:true});let s=stripTypeScriptTypes(fs.readFileSync(path.join(src,r),'utf8'),{mode:'transform'});s=s.replace(/(from\s*|import\s*)(['"])(\.[^'"]+)\2/g,(_,leader,q,ref)=>{transform(path.normalize(path.join(path.dirname(r),ref+'.ts')));return leader+q+ref+'.mjs'+q});fs.writeFileSync(dest,s)}
 transform(rel);return import(pathToFileURL(path.join(out,rel.replace(/\.ts$/,'.mjs'))))
}
export const id='11111111-1111-4111-8111-111111111111',id2='22222222-2222-4222-8222-222222222222',id3='33333333-3333-4333-8333-333333333333',id4='44444444-4444-4444-8444-444444444444',scope={legalEntityId:id,branchId:id2}
