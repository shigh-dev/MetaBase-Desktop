import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {load,root} from './support.mjs'
import path from 'node:path'
const defaults=await load('design-studio/design-defaults.ts'),v=await load('design-studio/design-validation.ts')
test('existing DocumentTemplate snapshot sanitization keeps embedded template JSON and clears external media IDs',()=>{
 const schema=readFileSync(path.join(root,'prisma/models/documents.prisma'),'utf8')
 assert.match(schema,/model DocumentTemplate\s*\{/);assert.match(schema,/layoutSchema\s+Json\?/);assert.match(schema,/contentHash\s+String\?/)
 const policy=readFileSync(path.join(root,'src/main/modules/backup/backup.policy-data.ts'),'utf8')
 const update=policy.match(/DocumentTemplate:\s*'([^']+)'/)?.[1];assert(update)
 const dataUrl='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/WZkAAAAASUVORK5CYII='
 const layout=defaults.defaultStudioLayout('fa');layout.watermark={mode:'image',value:'ad',opacity:12,rotation:0,width:30,height:20,x:1,y:1,color:'#222222',font:'Tahoma',repeat:'all'}
 const project={layout,assets:[{id:'ad',mime:'image/png',width:1,height:1,chars:dataUrl.length,dataUrl}]};assert(v.isStudioProject(project))
 const db=new DatabaseSync(':memory:')
 try{db.exec('CREATE TABLE DocumentTemplate (id TEXT PRIMARY KEY, layoutSchema TEXT, contentHash TEXT, logoMediaAssetId TEXT, watermarkMediaAssetId TEXT)')
  const json=JSON.stringify(project);db.prepare('INSERT INTO DocumentTemplate VALUES (?,?,?,?,?)').run('template',json,'hash','old-device-logo','old-device-watermark');db.exec('UPDATE DocumentTemplate SET '+update)
  const row=db.prepare('SELECT * FROM DocumentTemplate').get();assert.equal(row.layoutSchema,json);assert.equal(row.contentHash,'hash');assert.equal(row.logoMediaAssetId,null);assert.equal(row.watermarkMediaAssetId,null);assert(v.isStudioProject(JSON.parse(row.layoutSchema)))
 }finally{db.close()}
})
